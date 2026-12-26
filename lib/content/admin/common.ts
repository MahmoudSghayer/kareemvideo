import "server-only";
import { asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import {
  categories,
  clients,
  downloadFiles,
  downloads,
  downloadScreenshots,
  downloadVersions,
  mediaAssets,
  portfolioItems,
  siteMedia,
  type MediaAssetRow,
} from "@/lib/db/schema";
import { GRADE_SLOTS } from "../grade";
import { describeError } from "@/lib/http/describe-error";
import { HttpError } from "@/lib/http/errors";
import { markAssetsDeleting, purgeDeletingAssets } from "@/lib/storage/assets";
import type { UploadPurpose } from "@/lib/storage/file-rules";
import { applySubsetOrder } from "../order";
import { slugify, uniqueSlug } from "../slug";
import type { AssetUsage, CategoryScope } from "../types";

export const notFound = (what = "item") => new HttpError(404, "not_found", `No such ${what}.`);

export function fieldError(field: string, message: string): HttpError {
  return new HttpError(400, "validation_error", "Check the highlighted fields.", {
    fields: { [field]: [message] },
  });
}

export function parseId(value: string, what?: string): string {
  const id = z.uuid().safeParse(value);
  if (!id.success) throw notFound(what);
  return id.data;
}

/** Empty query parameters count as absent. */
export function parseQuery<S extends z.ZodType>(req: NextRequest, schema: S): z.output<S> {
  const entries = [...req.nextUrl.searchParams].filter(([, value]) => value !== "");
  return schema.parse(Object.fromEntries(entries));
}

export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

/** The Postgres error behind a driver or Drizzle error. */
function pgError(error: unknown): { code?: string; constraint_name?: string } {
  const cause = (error as { cause?: unknown } | null)?.cause;
  return (cause ?? error ?? {}) as { code?: string; constraint_name?: string };
}

const ASSET_CONSTRAINTS = /_asset_id_unique$/;

/**
 * Runs a write, mapping the unique indexes to API errors. `retrySlug` re-runs it when a
 * generated slug was taken by a parallel request.
 */
export async function guardUnique<T>(
  run: () => Promise<T>,
  { retrySlug = false }: { retrySlug?: boolean } = {},
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const { code, constraint_name: constraint = "" } = pgError(error);
      if (code !== "23505") throw error;
      if (ASSET_CONSTRAINTS.test(constraint)) {
        throw new HttpError(409, "asset_in_use", "That file is already used somewhere else.");
      }
      if (constraint === "download_versions_download_id_version_unique") {
        throw new HttpError(409, "version_exists", "That version already exists.");
      }
      if (constraint.includes("slug")) {
        if (retrySlug && attempt < 5) continue;
        throw new HttpError(409, "slug_taken", "That address is already taken.");
      }
      throw error;
    }
  }
}

export const slugTaken = () => new HttpError(409, "slug_taken", "That address is already taken.");

/** The supplied slug if free (else 409), or one generated from `title`. */
export function chooseSlug(
  supplied: string | undefined,
  title: string,
  taken: ReadonlySet<string>,
): string {
  if (supplied) {
    if (taken.has(supplied)) throw slugTaken();
    return supplied;
  }
  const base = slugify(title) || `item-${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
  return uniqueSlug(base, taken);
}

export async function assertCategory(
  tx: Db | Tx,
  categoryId: string | null | undefined,
  scope: CategoryScope,
): Promise<void> {
  if (!categoryId) return;
  const [category] = await tx
    .select({ scope: categories.scope })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .for("share");
  if (!category) throw fieldError("categoryId", "That category no longer exists.");
  if (category.scope !== scope) {
    throw new HttpError(
      422,
      "category_scope_mismatch",
      `That category is not a ${scope} category.`,
    );
  }
}

/** Where each of these assets is referenced. */
export async function findUsage(db: Db | Tx, ids: string[]): Promise<Map<string, AssetUsage[]>> {
  const usage = new Map<string, AssetUsage[]>();
  if (ids.length === 0) return usage;
  const add = (assetId: string | null, type: AssetUsage["type"], id: string, title: string) => {
    if (!assetId) return;
    const adminPath =
      type === "client-logo"
        ? "/admin/clients"
        : type === "site-hero"
          ? "/admin/settings?tab=hero"
          : type === "site-grade"
            ? "/admin/settings?tab=grade"
            : type === "site-about"
              ? "/admin/settings?tab=about"
          : `/admin/${type.startsWith("portfolio") ? "portfolio" : "downloads"}/${id}`;
    const list = usage.get(assetId) ?? [];
    list.push({ type, entityId: id, title, adminPath });
    usage.set(assetId, list);
  };

  const items = await db
    .select({
      id: portfolioItems.id,
      title: portfolioItems.title,
      media: portfolioItems.mediaAssetId,
      cover: portfolioItems.coverAssetId,
    })
    .from(portfolioItems)
    .where(
      sql`${inArray(portfolioItems.mediaAssetId, ids)} or ${inArray(portfolioItems.coverAssetId, ids)}`,
    );
  const wanted = new Set(ids);
  for (const item of items) {
    if (item.media && wanted.has(item.media)) add(item.media, "portfolio-media", item.id, item.title);
    if (item.cover && wanted.has(item.cover)) add(item.cover, "portfolio-cover", item.id, item.title);
  }
  for (const row of await db
    .select({ id: clients.id, title: clients.name, asset: clients.logoAssetId })
    .from(clients)
    .where(inArray(clients.logoAssetId, ids))) {
    add(row.asset, "client-logo", row.id, row.title);
  }
  for (const row of await db
    .select({ id: downloads.id, title: downloads.title, asset: downloads.coverAssetId })
    .from(downloads)
    .where(inArray(downloads.coverAssetId, ids))) {
    add(row.asset, "download-cover", row.id, row.title);
  }
  for (const row of await db
    .select({ id: downloads.id, title: downloads.title, asset: downloadFiles.assetId })
    .from(downloadFiles)
    .innerJoin(downloadVersions, eq(downloadVersions.id, downloadFiles.versionId))
    .innerJoin(downloads, eq(downloads.id, downloadVersions.downloadId))
    .where(inArray(downloadFiles.assetId, ids))) {
    add(row.asset, "download-file", row.id, row.title);
  }
  for (const row of await db
    .select({ id: downloads.id, title: downloads.title, asset: downloadScreenshots.assetId })
    .from(downloadScreenshots)
    .innerJoin(downloads, eq(downloads.id, downloadScreenshots.downloadId))
    .where(inArray(downloadScreenshots.assetId, ids))) {
    add(row.asset, "download-screenshot", row.id, row.title);
  }
  for (const row of await db
    .select({ id: siteMedia.slot, asset: siteMedia.assetId })
    .from(siteMedia)
    .where(inArray(siteMedia.assetId, ids))) {
    if (row.id === "hero") add(row.asset, "site-hero", row.id, "Hero picture");
    else if (row.id === "about") add(row.asset, "site-about", row.id, "About picture");
    else add(row.asset, "site-grade", row.id, `Two moods: ${row.id === GRADE_SLOTS.before ? "Before" : "After"}`);
  }
  return usage;
}

/** True when anything references the `media_assets` row of the outer query. */
export const referenced: SQL = sql`(
  exists (select 1 from portfolio_items p
          where p.media_asset_id = media_assets.id or p.cover_asset_id = media_assets.id)
  or exists (select 1 from clients c where c.logo_asset_id = media_assets.id)
  or exists (select 1 from downloads d where d.cover_asset_id = media_assets.id)
  or exists (select 1 from download_files f where f.asset_id = media_assets.id)
  or exists (select 1 from download_screenshots s where s.asset_id = media_assets.id)
  or exists (select 1 from site_media m where m.asset_id = media_assets.id)
)`;

export interface AssetClaim {
  id: string;
  purpose: UploadPurpose;
  /** The entity already holds this asset in this slot. */
  held?: boolean;
}

/**
 * Locks the asset rows for the rest of the transaction and checks that each may be attached.
 * The lock is what makes two requests claiming one file resolve to a single winner.
 */
export async function claimAssets(tx: Tx, claims: AssetClaim[]): Promise<void> {
  if (claims.length === 0) return;
  const ids = claims.map((c) => c.id);
  const rows = await tx
    .select()
    .from(mediaAssets)
    .where(inArray(mediaAssets.id, ids))
    .orderBy(asc(mediaAssets.id))
    .for("update");
  const byId = new Map<string, MediaAssetRow>(rows.map((r) => [r.id, r]));
  // Read after the lock, so a claim that just committed is visible.
  const usage = await findUsage(tx, ids);

  for (const claim of claims) {
    const asset = byId.get(claim.id);
    const invalid = (reason: string) =>
      new HttpError(422, "invalid_asset", `${asset?.originalName ?? claim.id}: ${reason}`, {
        details: { assetId: claim.id },
      });
    if (!asset) throw invalid("that file does not exist.");
    if (asset.status !== "ready") throw invalid("that file has not finished uploading.");
    if (asset.brokenAt) throw invalid("that file is broken. Upload it again.");
    if (asset.purpose !== claim.purpose) throw invalid("that file was not uploaded for this slot.");
    if (!claim.held && usage.has(claim.id)) {
      throw new HttpError(409, "asset_in_use", `${asset.originalName} is already used.`, {
        details: { assetId: claim.id, usage: usage.get(claim.id) },
      });
    }
  }
}

/**
 * Tombstones those of `ids` that nothing references any more; call after removing the reference,
 * in the same transaction. Returns what to hand to `purgeNow` after commit.
 */
export async function tombstoneUnused(tx: Tx, ids: (string | null)[]): Promise<string[]> {
  const candidates = ids.filter((id): id is string => id !== null);
  if (candidates.length === 0) return [];
  const locked = await tx
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(inArray(mediaAssets.id, candidates))
    .orderBy(asc(mediaAssets.id))
    .for("update");
  const usage = await findUsage(tx, candidates);
  const unused = locked.map((r) => r.id).filter((id) => !usage.has(id));
  await markAssetsDeleting(tx, unused);
  return unused;
}

/** Deletes tombstoned objects. Never throws: whatever fails stays `deleting` for a retry. */
export async function purgeNow(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  try {
    await purgeDeletingAssets(ids.length, ids);
  } catch (error) {
    console.error("[content] purge failed:", describeError(error));
  }
}

export async function assetsById(
  db: Db | Tx,
  ids: (string | null)[],
): Promise<Map<string, MediaAssetRow>> {
  const wanted = ids.filter((id): id is string => id !== null);
  if (wanted.length === 0) return new Map();
  const rows = await db.select().from(mediaAssets).where(inArray(mediaAssets.id, wanted));
  return new Map(rows.map((r) => [r.id, r]));
}

export async function categoriesById(
  db: Db | Tx,
  ids: (string | null)[],
): Promise<Map<string, { isVisible: boolean }>> {
  const wanted = ids.filter((id): id is string => id !== null);
  if (wanted.length === 0) return new Map();
  const rows = await db
    .select({ id: categories.id, isVisible: categories.isVisible })
    .from(categories)
    .where(inArray(categories.id, wanted));
  return new Map(rows.map((r) => [r.id, r]));
}

type SortableTable = PgTable & { id: AnyPgColumn; sortOrder: AnyPgColumn };

/** `end` for a row appended to a list, `top` for one that goes first. */
export async function nextSortOrder(
  tx: Db | Tx,
  table: SortableTable,
  place: "top" | "end",
  where?: SQL,
): Promise<number> {
  const edge =
    place === "end"
      ? sql<number>`coalesce(max(${table.sortOrder}), -1) + 1`
      : sql<number>`coalesce(min(${table.sortOrder}), 1) - 1`;
  const [row] = await tx
    .select({ value: edge.mapWith(Number) })
    .from(table as PgTable)
    .where(where);
  return row?.value ?? 0;
}

/**
 * Writes the new order of one list. `order` must list it as the dashboard shows it.
 * `updated_at` is left alone: moving a card is not editing it.
 */
export async function reorderRows(
  tx: Tx,
  table: SortableTable,
  order: SQL[],
  ids: string[],
  where?: SQL,
): Promise<void> {
  const rows = await tx
    .select({ id: table.id, sortOrder: table.sortOrder })
    .from(table as PgTable)
    .where(where)
    .orderBy(...order)
    .for("update");
  const next = applySubsetOrder(
    rows.map((r) => r.id as string),
    ids,
  );
  if (!next) throw fieldError("ids", "Lists an item that does not exist.");
  const current = new Map(rows.map((r) => [r.id as string, r.sortOrder as number]));
  const keepUpdatedAt = "updatedAt" in table ? { updatedAt: sql`updated_at` } : {};
  for (const [index, id] of next.entries()) {
    if (current.get(id) === index) continue;
    await tx
      .update(table as PgTable)
      .set({ sortOrder: index, ...keepUpdatedAt } as Record<string, unknown>)
      .where(eq(table.id, id));
  }
}

export const transaction = <T>(run: (tx: Tx) => Promise<T>): Promise<T> => getDb().transaction(run);
