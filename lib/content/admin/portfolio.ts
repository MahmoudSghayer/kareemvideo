import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import { portfolioItems, type MediaAssetRow, type PortfolioItemRow } from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import { toAssetDTO } from "@/lib/storage/assets";
import type { UploadPurpose } from "@/lib/storage/file-rules";
import { DEFAULT_PALETTE, isPaletteKey } from "../palettes";
import type { PortfolioBulk, PortfolioCreate, PortfolioQuery, PortfolioUpdate } from "../schemas";
import type { BulkResult, MediaType, PortfolioItemDTO } from "../types";
import { publicState } from "../visibility";
import {
  assertCategory,
  assetsById,
  categoriesById,
  chooseSlug,
  claimAssets,
  guardUnique,
  likePattern,
  nextSortOrder,
  notFound,
  purgeNow,
  reorderRows,
  tombstoneUnused,
  transaction,
  type AssetClaim,
} from "./common";

const order = [asc(portfolioItems.sortOrder), desc(portfolioItems.createdAt), asc(portfolioItems.id)];

const MEDIA_PURPOSE: Record<MediaType, UploadPurpose | null> = {
  video: "portfolio-video",
  image: "portfolio-image",
  link: null,
};

export function hasPreview(
  mediaType: MediaType,
  media: Pick<MediaAssetRow, "status" | "brokenAt"> | undefined,
  cover: Pick<MediaAssetRow, "status" | "brokenAt"> | undefined,
): boolean {
  const usable = (asset: Pick<MediaAssetRow, "status" | "brokenAt"> | undefined) =>
    asset?.status === "ready" && !asset.brokenAt;
  return usable(cover) || (mediaType === "image" && usable(media));
}

async function toDTOs(db: Db | Tx, rows: PortfolioItemRow[]): Promise<PortfolioItemDTO[]> {
  const assets = await assetsById(
    db,
    rows.flatMap((r) => [r.mediaAssetId, r.coverAssetId]),
  );
  const cats = await categoriesById(
    db,
    rows.map((r) => r.categoryId),
  );
  return rows.map((row) => {
    const category = row.categoryId ? (cats.get(row.categoryId) ?? null) : null;
    const media = row.mediaAssetId ? assets.get(row.mediaAssetId) : undefined;
    const cover = row.coverAssetId ? assets.get(row.coverAssetId) : undefined;
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      mediaType: row.mediaType,
      media: media ? toAssetDTO(media) : null,
      cover: cover ? toAssetDTO(cover) : null,
      hasPreview: hasPreview(row.mediaType, media, cover),
      externalUrl: row.externalUrl,
      metaLine: row.metaLine,
      badge: row.badge,
      tags: row.tags,
      palette: isPaletteKey(row.palette) ? row.palette : DEFAULT_PALETTE,
      categoryId: row.categoryId,
      isFeatured: row.isFeatured,
      status: row.status,
      publicState: publicState(row.status, category),
      sortOrder: row.sortOrder,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

const toDTO = async (db: Db | Tx, row: PortfolioItemRow) =>
  (await toDTOs(db, [row]))[0] as PortfolioItemDTO;

export async function listPortfolio(query: PortfolioQuery): Promise<PortfolioItemDTO[]> {
  const db = getDb();
  const { status, mediaType, categoryId, missing, q } = query;
  const rows = await db
    .select()
    .from(portfolioItems)
    .where(
      and(
        status && eq(portfolioItems.status, status),
        mediaType && eq(portfolioItems.mediaType, mediaType),
        categoryId === "none" ? isNull(portfolioItems.categoryId) : undefined,
        categoryId && categoryId !== "none" ? eq(portfolioItems.categoryId, categoryId) : undefined,
        q
          ? or(
              ilike(portfolioItems.title, likePattern(q)),
              ilike(portfolioItems.slug, likePattern(q)),
              ilike(portfolioItems.metaLine, likePattern(q)),
            )
          : undefined,
      ),
    )
    .orderBy(...order);
  const items = await toDTOs(db, rows);
  return missing ? items.filter((item) => !item.hasPreview) : items;
}

export async function getPortfolioItem(id: string): Promise<PortfolioItemDTO> {
  const db = getDb();
  const [row] = await db.select().from(portfolioItems).where(eq(portfolioItems.id, id));
  if (!row) throw notFound();
  return toDTO(db, row);
}

/** What still stops this item from being published. */
function missingForPublish(item: {
  mediaType: MediaType;
  mediaAssetId: string | null;
  externalUrl: string | null;
}): string[] {
  if (item.mediaType === "link") return item.externalUrl ? [] : ["Add the link."];
  return item.mediaAssetId ? [] : [`Upload the ${item.mediaType} file.`];
}

function assertPublishable(item: Parameters<typeof missingForPublish>[0]): void {
  const reasons = missingForPublish(item);
  if (reasons.length === 0) return;
  throw new HttpError(422, "not_publishable", `This cannot be published yet. ${reasons.join(" ")}`, {
    details: { reasons },
  });
}

async function takenSlugs(tx: Tx, excludeId?: string): Promise<Set<string>> {
  const rows = await tx
    .select({ slug: portfolioItems.slug })
    .from(portfolioItems)
    .where(excludeId ? ne(portfolioItems.id, excludeId) : undefined);
  return new Set(rows.map((r) => r.slug));
}

function mediaClaims(
  mediaType: MediaType,
  mediaAssetId: string | null,
  coverAssetId: string | null,
  current?: PortfolioItemRow,
): AssetClaim[] {
  const claims: AssetClaim[] = [];
  if (mediaAssetId) {
    const purpose = MEDIA_PURPOSE[mediaType];
    if (!purpose) {
      throw new HttpError(422, "invalid_asset", "A link item has no media file.", {
        details: { assetId: mediaAssetId },
      });
    }
    claims.push({ id: mediaAssetId, purpose, held: current?.mediaAssetId === mediaAssetId });
  }
  if (coverAssetId) {
    claims.push({
      id: coverAssetId,
      purpose: "cover",
      held: current?.coverAssetId === coverAssetId,
    });
  }
  return claims;
}

export async function createPortfolioItem(input: PortfolioCreate): Promise<PortfolioItemDTO> {
  return guardUnique(
    () =>
      transaction(async (tx) => {
        const mediaAssetId = input.mediaAssetId ?? null;
        const coverAssetId = input.coverAssetId ?? null;
        await assertCategory(tx, input.categoryId, "portfolio");
        await claimAssets(tx, mediaClaims(input.mediaType, mediaAssetId, coverAssetId));
        if (input.status === "published") {
          assertPublishable({
            mediaType: input.mediaType,
            mediaAssetId,
            externalUrl: input.externalUrl ?? null,
          });
        }
        const [row] = await tx
          .insert(portfolioItems)
          .values({
            ...input,
            slug: chooseSlug(input.slug, input.title, await takenSlugs(tx)),
            sortOrder: await nextSortOrder(tx, portfolioItems, "top"),
            publishedAt: input.status === "published" ? new Date() : null,
          })
          .returning();
        return toDTO(tx, row as PortfolioItemRow);
      }),
    { retrySlug: !input.slug },
  );
}

export async function updatePortfolioItem(
  id: string,
  input: PortfolioUpdate,
): Promise<PortfolioItemDTO> {
  const { item, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(portfolioItems)
        .where(eq(portfolioItems.id, id))
        .for("update");
      if (!current) throw notFound();

      const mediaType = input.mediaType ?? current.mediaType;
      // Media of the old type cannot fit the new one.
      const keptMedia = mediaType === current.mediaType ? current.mediaAssetId : null;
      const mediaAssetId = input.mediaAssetId !== undefined ? input.mediaAssetId : keptMedia;
      const coverAssetId =
        input.coverAssetId !== undefined ? input.coverAssetId : current.coverAssetId;
      const status = input.status ?? current.status;

      await assertCategory(tx, input.categoryId, "portfolio");
      await claimAssets(
        tx,
        mediaClaims(
          mediaType,
          mediaAssetId === current.mediaAssetId && mediaType === current.mediaType
            ? null
            : mediaAssetId,
          coverAssetId === current.coverAssetId ? null : coverAssetId,
          current,
        ),
      );
      if (status === "published") {
        assertPublishable({
          mediaType,
          mediaAssetId,
          externalUrl:
            input.externalUrl !== undefined ? input.externalUrl : current.externalUrl,
        });
      }
      if (input.slug) chooseSlug(input.slug, "", await takenSlugs(tx, id));

      const [row] = await tx
        .update(portfolioItems)
        .set({
          ...input,
          mediaAssetId,
          coverAssetId,
          publishedAt: current.publishedAt ?? (status === "published" ? new Date() : null),
          updatedAt: new Date(),
        })
        .where(eq(portfolioItems.id, id))
        .returning();
      const removed = await tombstoneUnused(tx, [
        current.mediaAssetId === mediaAssetId ? null : current.mediaAssetId,
        current.coverAssetId === coverAssetId ? null : current.coverAssetId,
      ]);
      return { item: await toDTO(tx, row as PortfolioItemRow), doomed: removed };
    }),
  );
  await purgeNow(doomed);
  return item;
}

async function removeItems(tx: Tx, rows: PortfolioItemRow[]): Promise<string[]> {
  if (rows.length === 0) return [];
  await tx.delete(portfolioItems).where(
    inArray(
      portfolioItems.id,
      rows.map((r) => r.id),
    ),
  );
  return tombstoneUnused(
    tx,
    rows.flatMap((r) => [r.mediaAssetId, r.coverAssetId]),
  );
}

export async function deletePortfolioItem(id: string): Promise<void> {
  const doomed = await transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(portfolioItems)
      .where(eq(portfolioItems.id, id))
      .for("update");
    if (rows.length === 0) throw notFound();
    return removeItems(tx, rows);
  });
  await purgeNow(doomed);
}

export async function reorderPortfolio(ids: string[]): Promise<void> {
  await transaction((tx) => reorderRows(tx, portfolioItems, order, ids));
}

export async function bulkPortfolio(input: PortfolioBulk): Promise<BulkResult> {
  const { result, doomed } = await transaction(async (tx) => {
    const { ids, action } = input;
    const rows = ids.length
      ? await tx
          .select()
          .from(portfolioItems)
          .where(inArray(portfolioItems.id, ids))
          .orderBy(asc(portfolioItems.id))
          .for("update")
      : [];
    const found = new Set(rows.map((r) => r.id));
    const skipped = ids.filter((id) => !found.has(id)).map((id) => ({ id, reason: "not_found" }));

    let targets = rows;
    if (action === "publish") {
      targets = rows.filter((row) => missingForPublish(row).length === 0);
      for (const row of rows) {
        if (missingForPublish(row).length > 0) {
          skipped.push({ id: row.id, reason: "not_publishable" });
        }
      }
    }
    if (action === "set-category") await assertCategory(tx, input.categoryId, "portfolio");

    let removed: string[] = [];
    if (action === "delete") {
      removed = await removeItems(tx, targets);
    } else {
      const changes = {
        publish: { status: "published" as const },
        unpublish: { status: "draft" as const },
        "set-category": { categoryId: input.categoryId ?? null },
        feature: { isFeatured: true },
        unfeature: { isFeatured: false },
      }[action];
      for (const row of targets) {
        await tx
          .update(portfolioItems)
          .set({
            ...changes,
            publishedAt: row.publishedAt ?? (action === "publish" ? new Date() : null),
            updatedAt: new Date(),
          })
          .where(eq(portfolioItems.id, row.id));
      }
    }
    return { result: { updated: targets.length, skipped }, doomed: removed };
  });
  await purgeNow(doomed);
  return result;
}
