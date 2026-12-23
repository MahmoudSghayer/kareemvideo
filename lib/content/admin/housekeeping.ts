import "server-only";
import { and, asc, eq, inArray, isNull, lt, or, sql, type SQL } from "drizzle-orm";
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
import { findUsage, referenced } from "./common";

export const HOUSEKEEPING_KEY = "_housekeeping";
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

/** Looks once more at every upload after its link has died; a changed file is removed. */
export async function recheckUploaded(limit: number): Promise<void> {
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
  for (const asset of rows) {
    try {
      const head = await storedObject(asset.bucket, asset.storageKey);
      const changed = asset.etag !== null && head?.ETag !== asset.etag;
      if (changed) {
        console.error(`[storage] asset ${asset.id} changed after it was verified; removing it`);
        await deleteObject(asset.bucket, asset.storageKey);
      }
      await db
        .update(mediaAssets)
        .set({
          linkExpiresAt: null,
          brokenAt: changed ? new Date() : null,
          updatedAt: sql`updated_at`,
        })
        .where(eq(mediaAssets.id, asset.id));
    } catch (error) {
      console.error(`[storage] re-check of asset ${asset.id} failed:`, describeError(error));
    }
  }
}

/** The second delete of objects whose upload link was still alive when they were deleted. */
export async function deleteRecreated(limit: number): Promise<void> {
  const db = getDb();
  const due = await db
    .select()
    .from(storageTombstones)
    .where(lt(storageTombstones.deleteAfter, sql`now()`))
    .limit(limit);
  for (const row of due) {
    try {
      await deleteObject(row.bucket, row.storageKey);
      await db.delete(storageTombstones).where(eq(storageTombstones.id, row.id));
    } catch (error) {
      console.error(`[storage] second delete failed:`, describeError(error));
    }
  }
}

/** Takes the once-an-hour slot; false when another request holds it. */
async function claimSlot(): Promise<boolean> {
  const value = { ranAt: new Date().toISOString() };
  const rows = await getDb()
    .insert(siteSettings)
    .values({ key: HOUSEKEEPING_KEY, value })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value, updatedAt: sql`now()` },
      setWhere: lt(siteSettings.updatedAt, hoursAgo(1)),
    })
    .returning({ key: siteSettings.key });
  return rows.length > 0;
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
export async function runHousekeeping(): Promise<{ ran: boolean; purged: number; failed: number }> {
  const result = { ran: false, purged: 0, failed: 0 };
  if (!(await claimSlot())) return result;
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
  await recheckUploaded(BUDGET);
  await pruneRows();
  return result;
}
