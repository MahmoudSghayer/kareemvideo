import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, type Tx } from "@/lib/db/client";
import { loginAttempts } from "@/lib/db/schema";
import { getSetupToken } from "@/lib/env";
import { HttpError } from "@/lib/http/errors";
import { getPinHash, lockPinHash, replacePinHash, upsertPinHash } from "./credentials";
import {
  createDevice,
  deleteAllDevices,
  deleteOtherDevices,
  findDeviceId,
  pruneDevices,
  touchDevice,
} from "./devices";
import { hashPin, needsRehash, validatePinPolicy, verifyPin } from "./pin";
import { markAttemptSuccess, reserveAttempt } from "./rate-limit";
import {
  createSession,
  revokeAllSessions,
  revokeOtherSessions,
  type AdminSession,
  type SessionOrigin,
} from "./session";

type Origin = SessionOrigin & { ip: string };

const invalidPin = (attemptsRemaining: number) =>
  new HttpError(401, "invalid_pin", "Wrong PIN.", { details: { attemptsRemaining } });

function assertPolicy(pin: string, field: "pin" | "newPin"): void {
  const result = validatePinPolicy(pin);
  if (!result.ok) {
    throw new HttpError(400, `pin_${result.code}`, result.message, {
      fields: { [field]: [result.message] },
    });
  }
}

/** The caller's own session is replaced too, so a copy of its cookie dies with the others. */
async function replaceAllSessions(
  origin: SessionOrigin,
  tx: Tx,
  expiresAt?: Date,
): Promise<string> {
  const { token, session } = await createSession(origin, tx, expiresAt);
  await revokeOtherSessions(session.id, tx);
  return token;
}

export interface SignIn {
  /** Session cookie value. */
  token: string;
  /** Device cookie value: the browser's own when still valid, otherwise a new one. */
  deviceToken: string;
}

export async function login(
  pin: string,
  origin: Origin,
  presentedDevice: string | null = null,
): Promise<SignIn> {
  const stored = await getPinHash();
  if (!stored) throw new HttpError(409, "not_configured", "No PIN has been set up yet.");
  const deviceId = await findDeviceId(presentedDevice);
  const attempt = await reserveAttempt(origin.ip, "login", deviceId);
  if (!(await verifyPin(pin, stored))) throw invalidPin(attempt.attemptsRemaining);
  const upgraded = needsRehash(stored) ? await hashPin(pin) : null;

  const created = await getDb().transaction(async (tx) => {
    // Refuses a login that raced a PIN change, which would otherwise outlive the revocation.
    if (upgraded) {
      if (!(await replacePinHash(stored, upgraded, tx, { keepUpdatedAt: true }))) return null;
    } else if (!(await lockPinHash(stored, tx))) {
      return null;
    }
    const { token } = await createSession(origin, tx);
    const known = deviceId !== null && (await touchDevice(deviceId, tx));
    const deviceToken = known ? (presentedDevice as string) : await createDevice(tx);
    await pruneDevices(tx);
    return { token, deviceToken };
  });
  if (!created) throw invalidPin(attempt.attemptsRemaining);
  await markAttemptSuccess(attempt.id);
  return created;
}

function tokensMatch(a: string, b: string): boolean {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export async function setupPin(
  setupToken: string,
  pin: string,
  origin: Origin,
): Promise<SignIn> {
  const expected = getSetupToken();
  if (!expected) throw new HttpError(403, "setup_disabled", "PIN setup is disabled.");
  const attempt = await reserveAttempt(origin.ip, "setup");
  if (!tokensMatch(setupToken.trim(), expected)) {
    throw new HttpError(401, "invalid_setup_token", "Wrong setup token.", {
      details: { attemptsRemaining: attempt.attemptsRemaining },
    });
  }
  await markAttemptSuccess(attempt.id);
  assertPolicy(pin, "pin");
  const pinHash = await hashPin(pin);
  const created = await getDb().transaction(async (tx) => {
    await upsertPinHash(pinHash, tx);
    await revokeAllSessions(tx);
    await deleteAllDevices(tx);
    const { token } = await createSession(origin, tx);
    return { token, deviceToken: await createDevice(tx) };
  });
  return created;
}

export async function changePin(
  session: AdminSession,
  currentPin: string,
  newPin: string,
  ip: string,
  presentedDevice: string | null = null,
): Promise<{ token: string }> {
  const stored = await getPinHash();
  if (!stored) throw new HttpError(409, "not_configured", "No PIN has been set up yet.");
  const deviceId = await findDeviceId(presentedDevice);
  const attempt = await reserveAttempt(ip, "change-pin", deviceId);
  if (!(await verifyPin(currentPin, stored))) throw invalidPin(attempt.attemptsRemaining);
  await markAttemptSuccess(attempt.id);
  assertPolicy(newPin, "newPin");
  if (newPin.normalize("NFC") === currentPin.normalize("NFC")) {
    const message = "Choose a PIN that differs from the current one.";
    throw new HttpError(400, "pin_unchanged", message, { fields: { newPin: [message] } });
  }
  const pinHash = await hashPin(newPin);
  return getDb().transaction(async (tx) => {
    if (!(await replacePinHash(stored, pinHash, tx))) {
      throw new HttpError(409, "pin_changed", "The PIN was changed elsewhere. Sign in again.");
    }
    const token = await replaceAllSessions({ ip, userAgent: session.userAgent }, tx);
    await deleteOtherDevices(deviceId, tx);
    return { token };
  });
}

export async function signOutOthers(
  session: AdminSession,
  presentedDevice: string | null,
): Promise<{ token: string }> {
  const deviceId = await findDeviceId(presentedDevice);
  return getDb().transaction(async (tx) => {
    const token = await replaceAllSessions(session, tx, session.expiresAt);
    await deleteOtherDevices(deviceId, tx);
    return { token };
  });
}

/** CLI reset: also lifts any lockout so the owner can sign in straight away. */
export async function resetPin(pin: string): Promise<void> {
  assertPolicy(pin, "pin");
  const pinHash = await hashPin(pin);
  await getDb().transaction(async (tx) => {
    await upsertPinHash(pinHash, tx);
    await revokeAllSessions(tx);
    await deleteAllDevices(tx);
    await tx.delete(loginAttempts).where(eq(loginAttempts.success, false));
  });
}
