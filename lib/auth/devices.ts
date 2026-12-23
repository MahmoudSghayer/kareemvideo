/**
 * Trusted devices. A device token is NOT a credential: its only use is choosing which
 * lockout counter a PIN attempt is judged by. Nothing here may grant access.
 */
import "server-only";
import { and, desc, eq, gt, lt, ne, notInArray, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { adminDevices } from "@/lib/db/schema";
import { DEVICE_MAX_AGE_SECONDS } from "./cookie-names";
import { hashToken, newToken, TOKEN_PATTERN } from "./token";

export const MAX_DEVICES = 20;

const oldestUsable = () => sql`now() - make_interval(secs => ${DEVICE_MAX_AGE_SECONDS})`;

export async function findDeviceId(token: string | null): Promise<string | null> {
  if (!token || !TOKEN_PATTERN.test(token)) return null;
  const [device] = await getDb()
    .select({ id: adminDevices.id })
    .from(adminDevices)
    .where(
      and(
        eq(adminDevices.tokenHash, hashToken(token)),
        gt(adminDevices.lastUsedAt, oldestUsable()),
      ),
    );
  return device?.id ?? null;
}

export async function createDevice(db: Db | Tx = getDb()): Promise<string> {
  const token = newToken();
  await db.insert(adminDevices).values({ tokenHash: hashToken(token) });
  return token;
}

/** False when the device has been removed since it was looked up. */
export async function touchDevice(id: string, db: Db | Tx = getDb()): Promise<boolean> {
  const rows = await db
    .update(adminDevices)
    .set({ lastUsedAt: sql`now()` })
    .where(eq(adminDevices.id, id))
    .returning({ id: adminDevices.id });
  return rows.length > 0;
}

export async function pruneDevices(db: Db | Tx = getDb()): Promise<void> {
  await db.delete(adminDevices).where(lt(adminDevices.lastUsedAt, oldestUsable()));
  const newest = db
    .select({ id: adminDevices.id })
    .from(adminDevices)
    .orderBy(desc(adminDevices.lastUsedAt), desc(adminDevices.createdAt))
    .limit(MAX_DEVICES);
  await db.delete(adminDevices).where(notInArray(adminDevices.id, newest));
}

export async function deleteAllDevices(db: Db | Tx = getDb()): Promise<void> {
  await db.delete(adminDevices);
}

export async function deleteOtherDevices(
  keepId: string | null,
  db: Db | Tx = getDb(),
): Promise<void> {
  await db.delete(adminDevices).where(keepId ? ne(adminDevices.id, keepId) : undefined);
}
