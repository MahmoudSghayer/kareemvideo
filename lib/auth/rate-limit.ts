import "server-only";
import { and, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { loginAttempts } from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import { addressKey, UNKNOWN_ADDRESS } from "@/lib/http/request";

export const LOCKOUT_WINDOW_SECONDS = 15 * 60;
export const MAX_FAILURES_PER_IP = 5;
export const MAX_FAILURES_PER_DEVICE = 5;
export const MAX_FAILURES_GLOBAL = 20;
const RETENTION_DAYS = 30;

export type AttemptKind = "login" | "setup" | "change-pin";

export interface AttemptContext {
  ip: string;
  kind: AttemptKind;
  /** Id of a device this browser proved it holds; null for unknown or missing cookies. */
  deviceId: string | null;
}

export interface PriorAttempt extends AttemptContext {
  id: number;
  success: boolean;
  ageSeconds: number;
}

export type LockoutDecision =
  | { locked: false; attemptsRemaining: number }
  | { locked: true; retryAfterSeconds: number };

const PIN_KINDS: AttemptKind[] = ["login", "change-pin"];

/** Ages of the failures that follow the latest success among `rows`. */
function failuresSinceSuccess(rows: PriorAttempt[]): number[] {
  const lastSuccess = Math.max(0, ...rows.filter((r) => r.success).map((r) => r.id));
  return rows.filter((r) => !r.success && r.id > lastSuccess).map((r) => r.ageSeconds);
}

/**
 * `prior` holds the other attempts inside the window. Three independent rules apply:
 * setup is limited per IP only; a trusted device is limited per device only; everyone else
 * is limited per IP and globally. `attemptsRemaining` assumes this attempt fails.
 */
export function decideLockout(attempt: AttemptContext, prior: PriorAttempt[]): LockoutDecision {
  let limits: [ages: number[], limit: number][];
  // Without an address, a per-address count would be one count for every visitor.
  const known = attempt.ip !== UNKNOWN_ADDRESS;
  if (attempt.kind === "setup") {
    const setups = prior.filter((r) => r.kind === "setup");
    limits = known
      ? [[failuresSinceSuccess(setups.filter((r) => r.ip === attempt.ip)), MAX_FAILURES_PER_IP]]
      : [[setups.filter((r) => !r.success).map((r) => r.ageSeconds), MAX_FAILURES_GLOBAL]];
  } else {
    const pinAttempts = prior.filter((r) => PIN_KINDS.includes(r.kind));
    if (attempt.deviceId !== null) {
      const own = pinAttempts.filter((r) => r.deviceId === attempt.deviceId);
      limits = [[failuresSinceSuccess(own), MAX_FAILURES_PER_DEVICE]];
    } else {
      const own = pinAttempts.filter((r) => r.ip === attempt.ip);
      const all = pinAttempts.filter((r) => !r.success).map((r) => r.ageSeconds);
      limits = [[all, MAX_FAILURES_GLOBAL]];
      if (known) limits.push([failuresSinceSuccess(own), MAX_FAILURES_PER_IP]);
    }
  }

  const waits = limits
    .filter(([ages, limit]) => ages.length >= limit)
    // The lock lifts when enough of the oldest failures leave the window to drop below the limit.
    .map(([ages, limit]) => {
      const youngestFirst = [...ages].sort((a, b) => a - b);
      return LOCKOUT_WINDOW_SECONDS - (youngestFirst[limit - 1] as number);
    });
  if (waits.length > 0) {
    return { locked: true, retryAfterSeconds: Math.max(1, Math.ceil(Math.max(...waits))) };
  }
  return {
    locked: false,
    attemptsRemaining: Math.min(...limits.map(([ages, limit]) => limit - ages.length - 1)),
  };
}

export interface Reservation {
  id: number;
  attemptsRemaining: number;
}

/** Only the rows `decideLockout` can use for this attempt. */
function relevantTo({ ip, kind, deviceId }: AttemptContext) {
  if (kind === "setup") {
    return and(eq(loginAttempts.kind, "setup"), eq(loginAttempts.ip, ip));
  }
  return and(
    inArray(loginAttempts.kind, PIN_KINDS),
    deviceId ? eq(loginAttempts.deviceId, deviceId) : undefined,
  );
}

async function priorAttempts(context: AttemptContext, ownId?: number): Promise<PriorAttempt[]> {
  return getDb()
    .select({
      id: loginAttempts.id,
      ip: loginAttempts.ip,
      kind: loginAttempts.kind,
      deviceId: loginAttempts.deviceId,
      success: loginAttempts.success,
      ageSeconds: sql<number>`extract(epoch from (now() - ${loginAttempts.createdAt}))::float8`,
    })
    .from(loginAttempts)
    .where(
      and(
        ownId === undefined ? undefined : ne(loginAttempts.id, ownId),
        gt(loginAttempts.createdAt, sql`now() - make_interval(secs => ${LOCKOUT_WINDOW_SECONDS})`),
        relevantTo(context),
      ),
    );
}

/** How long a sign-in from here would be refused for, or null. Records nothing. */
export async function runningLockout(ip: string, deviceId: string | null): Promise<number | null> {
  const context: AttemptContext = { ip: addressKey(ip), kind: "login", deviceId };
  const decision = decideLockout(context, await priorAttempts(context));
  return decision.locked ? decision.retryAfterSeconds : null;
}

/**
 * Records the attempt as a failure before it is evaluated, so parallel guesses cannot all
 * slip under the limit. Throws 429 when locked; the caller flips it with `markAttemptSuccess`.
 */
export async function reserveAttempt(
  ip: string,
  kind: AttemptKind,
  deviceId: string | null = null,
): Promise<Reservation> {
  const db = getDb();
  const context: AttemptContext = {
    ip: addressKey(ip),
    kind,
    deviceId: kind === "setup" ? null : deviceId,
  };
  const [row] = await db
    .insert(loginAttempts)
    .values({ ...context, success: false })
    .returning({ id: loginAttempts.id });
  const { id } = row as { id: number };

  const prior = await priorAttempts(context, id);

  const decision = decideLockout(context, prior);
  if (decision.locked) {
    // A refused attempt never tested a PIN; keeping it would extend the lock on every retry.
    await db.delete(loginAttempts).where(eq(loginAttempts.id, id));
    throw new HttpError(429, "locked", "Too many attempts. Try again later.", {
      details: { retryAfterSeconds: decision.retryAfterSeconds },
      headers: { "Retry-After": String(decision.retryAfterSeconds) },
    });
  }
  return { id, attemptsRemaining: decision.attemptsRemaining };
}

export async function markAttemptSuccess(id: number): Promise<void> {
  const db = getDb();
  await db.update(loginAttempts).set({ success: true }).where(eq(loginAttempts.id, id));
  await db
    .delete(loginAttempts)
    .where(lt(loginAttempts.createdAt, sql`now() - make_interval(days => ${RETENTION_DAYS})`));
}
