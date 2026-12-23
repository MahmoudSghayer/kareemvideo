import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  adminSessions,
  downloadEvents,
  loginAttempts,
  mediaAssets,
  rateLimitEvents,
  siteSettings,
  storageTombstones,
} from "@/lib/db/schema";
import { describeError } from "@/lib/http/describe-error";
import {
  deleteObject,
  markAssetsDeleting,
  purgeDeletingAssets,
  storedObject,
} from "@/lib/storage/assets";
import { LINK_GRACE_SECONDS } from "@/lib/storage/presign";
import { revalidateContent } from "../revalidate";
import { findUsage, referenced } from "./common";

export const HOUSEKEEPING_KEY = "_housekeeping";
const CLEANUP_KEY = "_cleanup";
const CLEANUP_EVERY_MS = 10 * 60_000;
const CLEANUP_TIME_MS = 1500;
const CLEANUP_BUDGET = 10;
const BUDGET = 25;
export const PENDING_MAX_AGE_HOURS = 24;
export const UNUSED_MAX_AGE_HOURS = 48;

const hoursAgo = (hours: number) => sql`now() - make_interval(secs => ${hours * 3600})`;
const daysAgo = (days: number) => hoursAgo(days * 24);

export async function tombstoneStalePending(limit: number): Promise<string[]> {
  const db = getDb();
  const stale = db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.status, "pending"),
        lt(mediaAssets.createdAt, hoursAgo(PENDING_MAX_AGE_HOURS)),
      ),
    )
    .limit(limit);
  const rows = await db
    .update(mediaAssets)
    .set({ status: "deleting" })
    // Conditional, so an upload that completes meanwhile is left alone.
    .where(and(inArray(mediaAssets.id, stale), eq(mediaAssets.status, "pending")))
    .returning({ id: mediaAssets.id });
  return rows.map((r) => r.id);
}

/**
 * A ready file that nothing references is an abandoned upload: there is no free-standing library.
 * `olderThan` is the age test: by upload start for housekeeping, by completion for manual cleanup.
 */
export async function tombstoneUnusedReady(olderThan: SQL, limit: number): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const candidates = await tx
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(
        and(
          eq(mediaAssets.status, "ready"),
          olderThan,
          sql`not ${referenced}`,
        ),
      )
      .orderBy(asc(mediaAssets.id))
      .limit(limit)
      .for("update", { skipLocked: true });
    const ids = candidates.map((c) => c.id);
    // Checked again now that the rows are locked: a claim may have committed in between.
    const usage = await findUsage(tx, ids);
    const unused = ids.filter((id) => !usage.has(id));
    await markAssetsDeleting(tx, unused);
    return unused;
  });
}

/** Gives up waiting, not working, at the deadline. */
function within<T>(deadline: number, work: Promise<T>): Promise<T> {
  if (deadline === Infinity) return work;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Storage did not answer in time")),
      Math.max(0, deadline - Date.now()),
    );
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Changes when a file is taken off the site, or a broken one is removed. */
export async function brokenFilesMarker(): Promise<string> {
  const [row] = await getDb()
    .select({
      marker: sql<string>`count(*) || ':' || coalesce(extract(epoch from max(${mediaAssets.brokenAt}))::text, '')`,
    })
    .from(mediaAssets)
    .where(isNotNull(mediaAssets.brokenAt));
  return row?.marker ?? "";
}

/**
 * Looks once more at every upload after its link has died; a changed file is removed, and the
 * public pages are refreshed. Call it from a route handler and await it: Next drops a refresh
 * that is asked for during a render (15) or after the response (14 and 15). An item whose
 * storage calls miss the deadline is left for the next pass, which sees what really happened.
 * Returns how many files were removed.
 */
export async function recheckUploaded(limit: number, deadline = Infinity): Promise<number> {
  const db = getDb();
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.status, "ready"),
        isNull(mediaAssets.brokenAt),
        lt(mediaAssets.linkExpiresAt, hoursAgo(LINK_GRACE_SECONDS / 3600)),
      ),
    )
    .orderBy(asc(mediaAssets.linkExpiresAt))
    .limit(limit);
  let removed = 0;
  for (const asset of rows) {
    if (Date.now() >= deadline) break;
    try {
      const head = await within(deadline, storedObject(asset.bucket, asset.storageKey));
      const changed = asset.etag !== null && head?.ETag !== asset.etag;
      if (changed) {
        console.error(`[storage] asset ${asset.id} changed after it was verified; removing it`);
        await within(deadline, deleteObject(asset.bucket, asset.storageKey));
      }
      await db
        .update(mediaAssets)
        .set({
          linkExpiresAt: null,
          brokenAt: changed ? new Date() : null,
          updatedAt: sql`updated_at`,
        })
        .where(eq(mediaAssets.id, asset.id));
      if (changed) removed++;
    } catch (error) {
      console.error(`[storage] re-check of asset ${asset.id} failed:`, describeError(error));
    }
  }
  // The only step here that changes what visitors see: the others delete what nothing uses.
  if (removed > 0) revalidateContent();
  return removed;
}

/** The second delete of objects whose upload link was still alive when they were deleted. */
export async function deleteRecreated(limit: number, deadline = Infinity): Promise<void> {
  const db = getDb();
  const due = await db
    .select()
    .from(storageTombstones)
    .where(lt(storageTombstones.deleteAfter, sql`now()`))
    .limit(limit);
  for (const row of due) {
    if (Date.now() >= deadline) return;
    try {
      await deleteObject(row.bucket, row.storageKey);
      await db.delete(storageTombstones).where(eq(storageTombstones.id, row.id));
    } catch (error) {
      console.error(`[storage] second delete failed:`, describeError(error));
    }
  }
}

/** One statement on the primary key, so only one server instance can win a period. */
async function claimSlot(key: string, everyHours: number): Promise<boolean> {
  const value = { ranAt: new Date().toISOString() };
  const rows = await getDb()
    .insert(siteSettings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value, updatedAt: sql`now()` },
      setWhere: lt(siteSettings.updatedAt, hoursAgo(everyHours)),
    })
    .returning({ key: siteSettings.key });
  return rows.length > 0;
}

export const claimCleanup = () => claimSlot(CLEANUP_KEY, CLEANUP_EVERY_MS / 3_600_000);

/** The steps with no effect on public pages, which may finish after the request has gone. */
async function tidy(deadline: number): Promise<void> {
  await deleteRecreated(CLEANUP_BUDGET, deadline);
  if (Date.now() >= deadline) return;
  const pending = await tombstoneStalePending(CLEANUP_BUDGET);
  if (pending.length > 0) await purgeDeletingAssets(pending.length, pending);
  if (Date.now() >= deadline) return;
  await purgeDeletingAssets(CLEANUP_BUDGET);
}

let lastAttempt = -Infinity;
/** For tests: makes this instance ask again. */
export const forgetCleanupAttempt = () => {
  lastAttempt = -Infinity;
};

/**
 * The security part of housekeeping, run from ordinary dashboard requests so that it does not
 * wait for the Overview. Never throws, and holds its caller for at most `CLEANUP_TIME_MS`.
 */
export async function runDeferredCleanup(): Promise<void> {
  // Asking for the slot is a database round trip, so each instance asks once per period at most.
  // Set before asking: a lost or failed claim waits as long as a won one.
  if (Date.now() - lastAttempt < CLEANUP_EVERY_MS) return;
  lastAttempt = Date.now();
  const deadline = Date.now() + CLEANUP_TIME_MS;
  const failed = (error: unknown) => {
    console.error("[cleanup]", describeError(error));
  };
  try {
    if (!(await claimCleanup())) return;
    // Awaited, not raced: it has to finish while the request is still open.
    await recheckUploaded(CLEANUP_BUDGET, deadline);
  } catch (error) {
    failed(error);
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, Math.max(0, deadline - Date.now()));
  });
  await Promise.race([tidy(deadline).catch(failed), limit]);
  clearTimeout(timer);
}

async function pruneRows(): Promise<void> {
  const db = getDb();
  await db.delete(loginAttempts).where(lt(loginAttempts.createdAt, daysAgo(30)));
  await db.delete(downloadEvents).where(lt(downloadEvents.createdAt, daysAgo(400)));
  await db.delete(rateLimitEvents).where(lt(rateLimitEvents.createdAt, hoursAgo(24)));
  await db
    .delete(adminSessions)
    .where(or(lt(adminSessions.expiresAt, daysAgo(30)), lt(adminSessions.revokedAt, daysAgo(30))));
}

/** At most once an hour, with a small budget so the request that triggers it stays quick. */
export async function runHousekeeping(): Promise<{
  ran: boolean;
  purged: number;
  failed: number;
  /** Files found changed and taken off the site. */
  changed: number;
}> {
  const result = { ran: false, purged: 0, failed: 0, changed: 0 };
  if (!(await claimSlot(HOUSEKEEPING_KEY, 1))) return result;
  result.ran = true;
  const purge = async (limit: number, ids?: string[]) => {
    if (ids && ids.length === 0) return;
    const { purged, failed } = await purgeDeletingAssets(limit, ids);
    result.purged += purged;
    result.failed += failed;
  };
  // Older failures first, so this run's own failures are not retried straight away.
  await purge(BUDGET);
  const pending = await tombstoneStalePending(BUDGET);
  await purge(pending.length, pending);
  const unused = await tombstoneUnusedReady(
    lt(mediaAssets.createdAt, hoursAgo(UNUSED_MAX_AGE_HOURS)),
    BUDGET,
  );
  await purge(unused.length, unused);
  await deleteRecreated(BUDGET);
  result.changed = await recheckUploaded(BUDGET);
  await pruneRows();
  return result;
}
