import "server-only";
import { and, desc, eq, gt, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { adminSessions, type AdminSessionRow } from "@/lib/db/schema";
import { SESSION_MAX_AGE_SECONDS } from "./cookie-names";
import { hashToken, newToken, TOKEN_PATTERN } from "./token";

export { hashToken };

export const IDLE_TIMEOUT_SECONDS = 24 * 60 * 60;
const TOUCH_INTERVAL_SECONDS = 5 * 60;

export type AdminSession = Omit<AdminSessionRow, "tokenHash" | "revokedAt">;

export interface SessionOrigin {
  ip: string | null;
  userAgent: string | null;
}

const columns = {
  id: adminSessions.id,
  ip: adminSessions.ip,
  userAgent: adminSessions.userAgent,
  createdAt: adminSessions.createdAt,
  lastSeenAt: adminSessions.lastSeenAt,
  expiresAt: adminSessions.expiresAt,
};

const secondsAgo = (seconds: number): SQL => sql`now() - make_interval(secs => ${seconds})`;

const isActive = () =>
  and(
    isNull(adminSessions.revokedAt),
    gt(adminSessions.expiresAt, sql`now()`),
    gt(adminSessions.lastSeenAt, secondsAgo(IDLE_TIMEOUT_SECONDS)),
  );

export async function createSession(
  origin: SessionOrigin,
  db: Db | Tx = getDb(),
  /** Set when replacing a session without the code, so that cannot lengthen its life. */
  expiresAt?: Date,
): Promise<{ token: string; session: AdminSession }> {
  const token = newToken();
  await db
    .delete(adminSessions)
    .where(
      or(
        lt(adminSessions.expiresAt, sql`now()`),
        lt(adminSessions.lastSeenAt, secondsAgo(IDLE_TIMEOUT_SECONDS)),
      ),
    );
  const [session] = await db
    .insert(adminSessions)
    .values({
      tokenHash: hashToken(token),
      ip: origin.ip,
      userAgent: origin.userAgent,
      expiresAt: expiresAt ?? sql`now() + make_interval(secs => ${SESSION_MAX_AGE_SECONDS})`,
    })
    .returning(columns);
  return { token, session: session as AdminSession };
}

export async function findSession(token: string): Promise<AdminSession | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const db = getDb();
  const [session] = await db
    .select(columns)
    .from(adminSessions)
    .where(and(eq(adminSessions.tokenHash, hashToken(token)), isActive()))
    .limit(1);
  if (!session) return null;
  await db
    .update(adminSessions)
    .set({ lastSeenAt: sql`now()` })
    .where(
      and(
        eq(adminSessions.id, session.id),
        lt(adminSessions.lastSeenAt, secondsAgo(TOUCH_INTERVAL_SECONDS)),
      ),
    );
  return session;
}

export function listActiveSessions(): Promise<AdminSession[]> {
  return getDb()
    .select(columns)
    .from(adminSessions)
    .where(isActive())
    .orderBy(desc(adminSessions.lastSeenAt));
}

async function revokeWhere(condition: SQL | undefined, db: Db | Tx): Promise<number> {
  const revoked = await db
    .update(adminSessions)
    .set({ revokedAt: sql`now()` })
    .where(and(isNull(adminSessions.revokedAt), condition))
    .returning({ id: adminSessions.id });
  return revoked.length;
}

export function revokeSession(id: string, db: Db | Tx = getDb()): Promise<number> {
  return revokeWhere(eq(adminSessions.id, id), db);
}

export function revokeOtherSessions(currentId: string, db: Db | Tx = getDb()): Promise<number> {
  return revokeWhere(ne(adminSessions.id, currentId), db);
}

export function revokeAllSessions(db: Db | Tx = getDb()): Promise<number> {
  return revokeWhere(undefined, db);
}
