import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { adminCredentials } from "@/lib/db/schema";

export async function getPinHash(db: Db | Tx = getDb()): Promise<string | null> {
  const [row] = await db.select({ pinHash: adminCredentials.pinHash }).from(adminCredentials);
  return row?.pinHash ?? null;
}

export async function upsertPinHash(pinHash: string, db: Db | Tx = getDb()): Promise<void> {
  await db
    .insert(adminCredentials)
    .values({ pinHash })
    .onConflictDoUpdate({
      target: adminCredentials.id,
      set: { pinHash, pinUpdatedAt: sql`now()` },
    });
}

/** Compare-and-swap; false when the PIN was changed since `previous` was read. */
export async function replacePinHash(
  previous: string,
  next: string,
  db: Db | Tx = getDb(),
  { keepUpdatedAt = false } = {},
): Promise<boolean> {
  const rows = await db
    .update(adminCredentials)
    .set({ pinHash: next, ...(keepUpdatedAt ? {} : { pinUpdatedAt: sql`now()` }) })
    .where(and(eq(adminCredentials.id, 1), eq(adminCredentials.pinHash, previous)))
    .returning({ id: adminCredentials.id });
  return rows.length > 0;
}

/** Locks the credential row for the transaction and reports whether it still holds `pinHash`. */
export async function lockPinHash(pinHash: string, tx: Tx): Promise<boolean> {
  const [row] = await tx
    .select({ pinHash: adminCredentials.pinHash })
    .from(adminCredentials)
    .for("share");
  return row?.pinHash === pinHash;
}
