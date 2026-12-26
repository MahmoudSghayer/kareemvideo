import "server-only";
import { createHmac } from "node:crypto";
import { and, desc, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { rateLimitEvents } from "@/lib/db/schema";
import { isDbConfigured } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { addressKey, UNKNOWN_ADDRESS } from "@/lib/http/request";

export interface RateLimitOptions {
  limit: number;
  windowSeconds: number;
  /** A second cap for one subject over a longer window, at most the 24 hours that rows are kept. */
  longer?: { limit: number; windowSeconds: number };
  /** Cap across all subjects. */
  globalLimit?: number;
  /** Defaults to `windowSeconds`. */
  globalWindowSeconds?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

const RETENTION_HOURS = 24;

/**
 * An HMAC, because a plain hash of an IPv4 address can be reversed by trying all of them. The key
 * comes from DATABASE_URL, which every deployment has and which is never stored with the data.
 * Including the day keeps a visitor unlinkable across days.
 */
export function rateLimitSubject(ip: string, now = new Date()): string {
  const day = now.toISOString().slice(0, 10);
  const key = createHmac("sha256", process.env.DATABASE_URL ?? "")
    .update("rate-limit-subject")
    .digest();
  return createHmac("sha256", key).update(`${addressKey(ip)}|${day}`).digest("hex").slice(0, 32);
}

const since = (seconds: number) => sql`now() - make_interval(secs => ${seconds})`;

/** Seconds until the window has room again, or 0 while `limit` is not exceeded. */
async function overLimit(
  bucket: string,
  subject: string | null,
  limit: number,
  windowSeconds: number,
): Promise<number> {
  const rows = await getDb()
    .select({ age: sql<number>`extract(epoch from (now() - ${rateLimitEvents.createdAt}))::float8` })
    .from(rateLimitEvents)
    .where(
      and(
        eq(rateLimitEvents.bucket, bucket),
        subject === null ? undefined : eq(rateLimitEvents.subject, subject),
        gt(rateLimitEvents.createdAt, since(windowSeconds)),
      ),
    )
    .orderBy(desc(rateLimitEvents.createdAt))
    .limit(limit + 1);
  if (rows.length <= limit) return 0;
  return Math.max(1, Math.ceil(windowSeconds - (rows[limit] as { age: number }).age));
}

/**
 * Reserve-then-count, so parallel requests cannot all slip under the limit. Fails open: these are
 * convenience limits, not security boundaries.
 */
export async function takeRateLimit(
  bucket: string,
  ip: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const open = { allowed: true, retryAfterSeconds: 0 };
  if (!isDbConfigured()) return open;
  const { limit, windowSeconds, longer, globalLimit, globalWindowSeconds = windowSeconds } = options;
  try {
    const db = getDb();
    await db
      .delete(rateLimitEvents)
      .where(lt(rateLimitEvents.createdAt, since(RETENTION_HOURS * 3600)));
    const subject = rateLimitSubject(ip);
    const [row] = await db
      .insert(rateLimitEvents)
      .values({ bucket, subject })
      .returning({ id: rateLimitEvents.id });
    let retryAfterSeconds =
      ip === UNKNOWN_ADDRESS ? 0 : await overLimit(bucket, subject, limit, windowSeconds);
    if (longer && ip !== UNKNOWN_ADDRESS) {
      retryAfterSeconds = Math.max(
        retryAfterSeconds,
        await overLimit(bucket, subject, longer.limit, longer.windowSeconds),
      );
    }
    if (globalLimit !== undefined) {
      retryAfterSeconds = Math.max(
        retryAfterSeconds,
        await overLimit(bucket, null, globalLimit, globalWindowSeconds),
      );
    }
    if (retryAfterSeconds === 0) return open;
    // A refused request did nothing; keeping it would extend the limit on every retry.
    await db.delete(rateLimitEvents).where(eq(rateLimitEvents.id, (row as { id: number }).id));
    return { allowed: false, retryAfterSeconds };
  } catch (error) {
    console.error("[rate-limit]", describeError(error));
    return open;
  }
}

/** What `takeRateLimit` would answer now, without using up any of the budget. */
export async function peekRateLimit(
  bucket: string,
  ip: string,
  { limit, windowSeconds, longer, globalLimit, globalWindowSeconds = windowSeconds }: RateLimitOptions,
): Promise<RateLimitResult> {
  const open = { allowed: true, retryAfterSeconds: 0 };
  if (!isDbConfigured()) return open;
  try {
    // One less than the limit: there has to be room for the request that would follow.
    let retryAfterSeconds =
      ip === UNKNOWN_ADDRESS
        ? 0
        : await overLimit(bucket, rateLimitSubject(ip), limit - 1, windowSeconds);
    if (longer && ip !== UNKNOWN_ADDRESS) {
      retryAfterSeconds = Math.max(
        retryAfterSeconds,
        await overLimit(bucket, rateLimitSubject(ip), longer.limit - 1, longer.windowSeconds),
      );
    }
    if (globalLimit !== undefined) {
      retryAfterSeconds = Math.max(
        retryAfterSeconds,
        await overLimit(bucket, null, globalLimit - 1, globalWindowSeconds),
      );
    }
    return retryAfterSeconds === 0 ? open : { allowed: false, retryAfterSeconds };
  } catch (error) {
    console.error("[rate-limit]", describeError(error));
    return open;
  }
}
