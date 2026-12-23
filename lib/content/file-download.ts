import "server-only";
import { eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  categories,
  downloadEvents,
  downloadFiles,
  downloads,
  downloadVersions,
  mediaAssets,
  type MediaAssetRow,
} from "@/lib/db/schema";
import { describeError } from "@/lib/http/describe-error";
import { isPubliclyVisible } from "./visibility";

export const MAX_RECORDED_PER_MINUTE = 600;
const EVENT_RETENTION_DAYS = 400;

const CRAWLER = /bot\b|bot[/;-]|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless/i;

export function isUncounted(headers: { get(name: string): string | null }): boolean {
  const purpose = `${headers.get("purpose") ?? ""} ${headers.get("sec-purpose") ?? ""}`;
  if (/prefetch|preview/i.test(purpose)) return true;
  return CRAWLER.test(headers.get("user-agent") ?? "");
}

export interface PublicFile {
  fileId: string;
  downloadId: string;
  asset: MediaAssetRow;
}

/** The file if it belongs to a publicly visible download and is ready, else null. */
export async function findPublicFile(fileId: string): Promise<PublicFile | null> {
  const [row] = await getDb()
    .select({
      downloadId: downloads.id,
      status: downloads.status,
      categoryVisible: categories.isVisible,
      asset: mediaAssets,
    })
    .from(downloadFiles)
    .innerJoin(downloadVersions, eq(downloadVersions.id, downloadFiles.versionId))
    .innerJoin(downloads, eq(downloads.id, downloadVersions.downloadId))
    .innerJoin(mediaAssets, eq(mediaAssets.id, downloadFiles.assetId))
    .leftJoin(categories, eq(categories.id, downloads.categoryId))
    .where(eq(downloadFiles.id, fileId));
  if (!row || row.asset.status !== "ready" || row.asset.brokenAt) return null;
  const category = row.categoryVisible === null ? null : { isVisible: row.categoryVisible };
  if (!isPubliclyVisible(row.status, category)) return null;
  return { fileId, downloadId: row.downloadId, asset: row.asset };
}

/** The public page a file is offered on, even when the file itself can no longer be served. */
export async function findDownloadPageSlug(fileId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ slug: downloads.slug, status: downloads.status, categoryVisible: categories.isVisible })
    .from(downloadFiles)
    .innerJoin(downloadVersions, eq(downloadVersions.id, downloadFiles.versionId))
    .innerJoin(downloads, eq(downloads.id, downloadVersions.downloadId))
    .leftJoin(categories, eq(categories.id, downloads.categoryId))
    .where(eq(downloadFiles.id, fileId));
  if (!row) return null;
  const category = row.categoryVisible === null ? null : { isVisible: row.categoryVisible };
  return isPubliclyVisible(row.status, category) ? row.slug : null;
}

/** Statistics only: never lets a failure stop the download. */
export async function recordDownload({ fileId, downloadId }: PublicFile): Promise<void> {
  try {
    const db = getDb();
    const recent = await db.$count(
      downloadEvents,
      gt(downloadEvents.createdAt, sql`now() - interval '1 minute'`),
    );
    // A flood is served but not counted, so it cannot inflate the numbers or grow the table.
    if (recent >= MAX_RECORDED_PER_MINUTE) return;
    await db.transaction(async (tx) => {
      await tx.insert(downloadEvents).values({ downloadId, fileId });
      await tx
        .update(downloadFiles)
        .set({ downloadCount: sql`${downloadFiles.downloadCount} + 1` })
        .where(eq(downloadFiles.id, fileId));
      await tx
        .update(downloads)
        // Being downloaded is not an edit.
        .set({
          downloadCount: sql`${downloads.downloadCount} + 1`,
          updatedAt: sql`updated_at`,
        })
        .where(eq(downloads.id, downloadId));
    });
    await db
      .delete(downloadEvents)
      .where(
        lt(downloadEvents.createdAt, sql`now() - make_interval(days => ${EVENT_RETENTION_DAYS})`),
      );
  } catch (error) {
    console.error("[downloads] could not record a download:", describeError(error));
  }
}
