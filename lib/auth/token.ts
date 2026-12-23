import "server-only";
import { createHash, randomBytes } from "node:crypto";

// 32 random bytes in base64url; only the sha256 is ever stored.
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
