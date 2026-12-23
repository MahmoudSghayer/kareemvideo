import "server-only";
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

export { validatePinPolicy, type PinPolicyResult } from "./pin-policy";

export interface ScryptParams {
  N: number;
  r: number;
  p: number;
}

export const SCRYPT_PARAMS: ScryptParams = { N: 2 ** 17, r: 8, p: 1 };
const SALT_BYTES = 16;
const KEY_BYTES = 64;

function derive(pin: string, salt: Buffer, length: number, params: ScryptParams): Promise<Buffer> {
  const maxmem = 256 * params.N * params.r;
  return new Promise((resolve, reject) => {
    scrypt(pin.normalize("NFC"), salt, length, { ...params, maxmem }, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

export function parsePinHash(
  stored: string,
): (ScryptParams & { salt: Buffer; hash: Buffer }) | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [N, r, p] = parts.slice(1, 4).map((v) => (/^\d+$/.test(v) ? Number(v) : NaN)) as [
    number,
    number,
    number,
  ];
  // Upper bounds keep a corrupted row from exhausting memory or CPU.
  const validN = N >= 2 && N <= 2 ** 20 && Number.isInteger(Math.log2(N));
  if (!validN || !(r >= 1 && r <= 16) || !(p >= 1 && p <= 4)) return null;
  const salt = Buffer.from(parts[4] ?? "", "base64");
  const hash = Buffer.from(parts[5] ?? "", "base64");
  if (salt.length < 8 || hash.length < 32) return null;
  return { N, r, p, salt, hash };
}

export async function hashPin(pin: string, params: ScryptParams = SCRYPT_PARAMS): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const key = await derive(pin, salt, KEY_BYTES, params);
  const { N, r, p } = params;
  return ["scrypt", N, r, p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const parsed = parsePinHash(stored);
  if (!parsed) return false;
  const { N, r, p, salt, hash } = parsed;
  return timingSafeEqual(await derive(pin, salt, hash.length, { N, r, p }), hash);
}

export function needsRehash(stored: string): boolean {
  const parsed = parsePinHash(stored);
  if (!parsed) return true;
  return (
    parsed.N !== SCRYPT_PARAMS.N ||
    parsed.r !== SCRYPT_PARAMS.r ||
    parsed.p !== SCRYPT_PARAMS.p ||
    parsed.hash.length !== KEY_BYTES
  );
}
