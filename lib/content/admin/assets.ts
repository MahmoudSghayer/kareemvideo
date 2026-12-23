import "server-only";
import { and, desc, eq, gte, ilike, lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { mediaAssets, type MediaAssetRow } from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import {
  markAssetsDeleting,
  presignDownload,
  publicUrlFor,
  purgeDeletingAssets,
  toAssetDTO,
} from "@/lib/storage/assets";
import { getStorage } from "@/lib/storage/client";
import { CLEANUP_MIN_AGE_MINUTES, type AssetCleanup, type AssetListQuery } from "../schemas";
import type { AssetAdminDTO } from "../types";
import {
  fieldError,
  findUsage,
  likePattern,
  notFound,
  purgeNow,
  referenced,
  transaction,
} from "./common";
import { tombstoneStalePending, tombstoneUnusedReady } from "./housekeeping";

export async function withUsage(rows: MediaAssetRow[]): Promise<AssetAdminDTO[]> {
  const usage = await findUsage(
    getDb(),
    rows.map((r) => r.id),
  );
  return rows.map((row) => ({ ...toAssetDTO(row), usage: usage.get(row.id) ?? [] }));
}

// The cursor carries the timestamp at full precision; a JS Date would lose the microseconds.
const CURSOR = /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?[+-]\d\d(?::\d\d)?)\|([0-9a-f-]{36})$/;

function decodeCursor(cursor: string): { at: string; id: string } {
  const match = CURSOR.exec(Buffer.from(cursor, "base64url").toString());
  if (!match) throw fieldError("cursor", "Invalid cursor.");
  return { at: match[1] as string, id: match[2] as string };
}

export async function listAssets(
  query: AssetListQuery,
): Promise<{ assets: AssetAdminDTO[]; nextCursor: string | null }> {
  const { kind, bucket, purpose, usage, q, limit } = query;
  const after = query.cursor ? decodeCursor(query.cursor) : null;
  const rows = await getDb()
    .select({ asset: mediaAssets, at: sql<string>`${mediaAssets.createdAt}::text` })
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.status, "ready"),
        kind && eq(mediaAssets.kind, kind),
        bucket && eq(mediaAssets.bucket, bucket),
        purpose ? eq(mediaAssets.purpose, purpose) : undefined,
        q ? ilike(mediaAssets.originalName, likePattern(q)) : undefined,
        usage === "used" ? referenced : undefined,
        usage === "unused" ? sql`not ${referenced}` : undefined,
        after
          ? sql`(${mediaAssets.createdAt}, ${mediaAssets.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(mediaAssets.createdAt), desc(mediaAssets.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    assets: await withUsage(page.map((r) => r.asset)),
    nextCursor:
      rows.length > limit && last
        ? Buffer.from(`${last.at}|${last.asset.id}`).toString("base64url")
        : null,
  };
}

async function findAsset(id: string): Promise<MediaAssetRow> {
  const [row] = await getDb().select().from(mediaAssets).where(eq(mediaAssets.id, id));
  if (!row) throw notFound("file");
  return row;
}

export async function getAsset(id: string): Promise<AssetAdminDTO> {
  return (await withUsage([await findAsset(id)]))[0] as AssetAdminDTO;
}

export async function assetDownloadUrl(id: string): Promise<string> {
  const asset = await findAsset(id);
  if (asset.status !== "ready" || asset.brokenAt) throw notFound("file");
  getStorage();
  return publicUrlFor(asset) ?? presignDownload(asset);
}

export async function deleteAsset(id: string): Promise<void> {
  await transaction(async (tx) => {
    const [row] = await tx
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(eq(mediaAssets.id, id))
      .for("update");
    if (!row) throw notFound("file");
    // Read after the lock, so a claim that just committed is visible.
    const usage = (await findUsage(tx, [id])).get(id);
    if (usage) {
      throw new HttpError(409, "asset_in_use", "This file is in use.", { details: { usage } });
    }
    await markAssetsDeleting(tx, [id]);
  });
  await purgeNow([id]);
}

const BATCH = 100;

export { CLEANUP_MIN_AGE_MINUTES };

// `updated_at` of a ready file is when its upload completed.
const cutoff = sql`now() - make_interval(mins => ${CLEANUP_MIN_AGE_MINUTES})`;

/** `kept` counts unused files left alone because they are too recent. */
export async function cleanupAssets(
  input: AssetCleanup,
): Promise<{ deleted: number; failed: number; kept: number }> {
  const total = { deleted: 0, failed: 0, kept: 0 };
  const add = ({ purged, failed }: { purged: number; failed: number }) => {
    total.deleted += purged;
    total.failed += failed;
  };
  const drain = async (tombstone: () => Promise<string[]>) => {
    for (;;) {
      const ids = await tombstone();
      if (ids.length === 0) return;
      add(await purgeDeletingAssets(ids.length, ids));
    }
  };
  // Retry old tombstones first, so ones created below are not counted as failures twice.
  if (input.deleting) add(await purgeDeletingAssets(1000));
  if (input.unused) {
    await drain(() => tombstoneUnusedReady(lt(mediaAssets.updatedAt, cutoff), BATCH));
    total.kept = await getDb().$count(
      mediaAssets,
      and(eq(mediaAssets.status, "ready"), gte(mediaAssets.updatedAt, cutoff), sql`not ${referenced}`),
    );
  }
  if (input.pending) await drain(() => tombstoneStalePending(BATCH));
  return total;
}
