import "server-only";
import { and, asc, desc, eq, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import {
  downloadFiles,
  downloads,
  downloadScreenshots,
  downloadVersions,
  mediaAssets,
  type DownloadRow,
  type DownloadVersionRow,
} from "@/lib/db/schema";
import { HttpError } from "@/lib/http/errors";
import { toAssetDTO } from "@/lib/storage/assets";
import type {
  DownloadBulk,
  DownloadCreate,
  DownloadQuery,
  DownloadUpdate,
  FileCreate,
  FileUpdate,
  VersionCreate,
  VersionUpdate,
} from "../schemas";
import type {
  BulkResult,
  DownloadDetailDTO,
  DownloadDTO,
  DownloadFileDTO,
  DownloadVersionDTO,
} from "../types";
import { downloadPublicState } from "../visibility";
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
} from "./common";

const order = [asc(downloads.sortOrder), desc(downloads.createdAt), asc(downloads.id)];
const versionOrder = [
  desc(downloadVersions.releasedAt),
  desc(downloadVersions.createdAt),
  asc(downloadVersions.id),
];
const fileOrder = [asc(downloadFiles.sortOrder), asc(downloadFiles.createdAt), asc(downloadFiles.id)];

async function versionsOf(db: Db | Tx, downloadIds: string[]): Promise<DownloadVersionDTO[]> {
  if (downloadIds.length === 0) return [];
  const versions = await db
    .select()
    .from(downloadVersions)
    .where(inArray(downloadVersions.downloadId, downloadIds))
    .orderBy(...versionOrder);
  const files = versions.length
    ? await db
        .select({ file: downloadFiles, asset: mediaAssets })
        .from(downloadFiles)
        .innerJoin(mediaAssets, eq(mediaAssets.id, downloadFiles.assetId))
        .where(
          inArray(
            downloadFiles.versionId,
            versions.map((v) => v.id),
          ),
        )
        .orderBy(...fileOrder)
    : [];
  const byVersion = new Map<string, DownloadFileDTO[]>();
  for (const { file, asset } of files) {
    const list = byVersion.get(file.versionId) ?? [];
    list.push({
      id: file.id,
      versionId: file.versionId,
      asset: toAssetDTO(asset),
      label: file.label,
      platform: file.platform,
      isPrimary: file.isPrimary,
      sortOrder: file.sortOrder,
      downloadCount: file.downloadCount,
    });
    byVersion.set(file.versionId, list);
  }
  return versions.map((v) => ({
    id: v.id,
    downloadId: v.downloadId,
    version: v.version,
    changelog: v.changelog,
    releasedAt: v.releasedAt.toISOString(),
    isCurrent: v.isCurrent,
    files: byVersion.get(v.id) ?? [],
  }));
}

async function toDTOs(
  db: Db | Tx,
  rows: DownloadRow[],
  versions: DownloadVersionDTO[],
): Promise<DownloadDTO[]> {
  const covers = await assetsById(
    db,
    rows.map((r) => r.coverAssetId),
  );
  const cats = await categoriesById(
    db,
    rows.map((r) => r.categoryId),
  );
  return rows.map((row) => {
    const category = row.categoryId ? (cats.get(row.categoryId) ?? null) : null;
    const hasReadyFile = versions.some(
      (v) => v.downloadId === row.id && v.files.some((f) => f.asset.status === "ready" && !f.asset.broken),
    );
    const cover = row.coverAssetId ? covers.get(row.coverAssetId) : undefined;
    const current = versions.find((v) => v.downloadId === row.id && v.isCurrent);
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      description: row.description,
      categoryId: row.categoryId,
      cover: cover ? toAssetDTO(cover) : null,
      tags: row.tags,
      fileTypeLabel: row.fileTypeLabel,
      docsUrl: row.docsUrl,
      githubUrl: row.githubUrl,
      isFeatured: row.isFeatured,
      status: row.status,
      publicState: downloadPublicState(row.status, category, hasReadyFile),
      sortOrder: row.sortOrder,
      downloadCount: row.downloadCount,
      publishedAt: row.publishedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      currentVersion: current
        ? {
            id: current.id,
            version: current.version,
            releasedAt: current.releasedAt,
            fileCount: current.files.length,
            totalSizeBytes: current.files.reduce((sum, f) => sum + f.asset.sizeBytes, 0),
          }
        : null,
    };
  });
}

async function detail(db: Db | Tx, id: string): Promise<DownloadDetailDTO> {
  const [row] = await db.select().from(downloads).where(eq(downloads.id, id));
  if (!row) throw notFound("download");
  const versions = await versionsOf(db, [id]);
  const [dto] = await toDTOs(db, [row], versions);
  const shots = await db
    .select({ id: downloadScreenshots.id, asset: mediaAssets })
    .from(downloadScreenshots)
    .innerJoin(mediaAssets, eq(mediaAssets.id, downloadScreenshots.assetId))
    .where(eq(downloadScreenshots.downloadId, id))
    .orderBy(asc(downloadScreenshots.sortOrder), asc(downloadScreenshots.id));
  return {
    ...(dto as DownloadDTO),
    versions,
    screenshots: shots.map((s) => ({ id: s.id, asset: toAssetDTO(s.asset) })),
  };
}

export const getDownload = (id: string): Promise<DownloadDetailDTO> => detail(getDb(), id);

export async function listDownloads(query: DownloadQuery): Promise<DownloadDTO[]> {
  const db = getDb();
  const { status, categoryId, q } = query;
  const rows = await db
    .select()
    .from(downloads)
    .where(
      and(
        status && eq(downloads.status, status),
        categoryId === "none" ? isNull(downloads.categoryId) : undefined,
        categoryId && categoryId !== "none" ? eq(downloads.categoryId, categoryId) : undefined,
        q
          ? or(
              ilike(downloads.title, likePattern(q)),
              ilike(downloads.slug, likePattern(q)),
              ilike(downloads.summary, likePattern(q)),
            )
          : undefined,
      ),
    )
    .orderBy(...order);
  const versions = await versionsOf(
    db,
    rows.map((r) => r.id),
  );
  return toDTOs(db, rows, versions);
}

/** The ids among `ids` whose current version has at least one file. */
async function publishableIds(tx: Tx, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await tx
    .selectDistinct({ id: downloadVersions.downloadId })
    .from(downloadVersions)
    .innerJoin(downloadFiles, eq(downloadFiles.versionId, downloadVersions.id))
    .where(and(inArray(downloadVersions.downloadId, ids), eq(downloadVersions.isCurrent, true)));
  return new Set(rows.map((r) => r.id));
}

function notPublishable(): HttpError {
  const reasons = ["Add a current version with at least one file."];
  return new HttpError(422, "not_publishable", `This cannot be published yet. ${reasons[0]}`, {
    details: { reasons },
  });
}

async function takenSlugs(tx: Tx, excludeId?: string): Promise<Set<string>> {
  const rows = await tx
    .select({ slug: downloads.slug })
    .from(downloads)
    .where(excludeId ? ne(downloads.id, excludeId) : undefined);
  return new Set(rows.map((r) => r.slug));
}

export async function createDownload(input: DownloadCreate): Promise<DownloadDetailDTO> {
  return guardUnique(
    () =>
      transaction(async (tx) => {
        await assertCategory(tx, input.categoryId, "download");
        if (input.coverAssetId) {
          await claimAssets(tx, [{ id: input.coverAssetId, purpose: "cover" }]);
        }
        // A new download has no version yet.
        if (input.status === "published") throw notPublishable();
        const [row] = await tx
          .insert(downloads)
          .values({
            ...input,
            slug: chooseSlug(input.slug, input.title, await takenSlugs(tx)),
            sortOrder: await nextSortOrder(tx, downloads, "top"),
          })
          .returning({ id: downloads.id });
        return detail(tx, (row as { id: string }).id);
      }),
    { retrySlug: !input.slug },
  );
}

async function lockDownload(tx: Tx, id: string): Promise<DownloadRow> {
  const [row] = await tx.select().from(downloads).where(eq(downloads.id, id)).for("update");
  if (!row) throw notFound("download");
  return row;
}

export async function updateDownload(
  id: string,
  input: DownloadUpdate,
): Promise<DownloadDetailDTO> {
  const { download, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      const current = await lockDownload(tx, id);
      await assertCategory(tx, input.categoryId, "download");
      const replaced =
        input.coverAssetId !== undefined && input.coverAssetId !== current.coverAssetId;
      if (replaced && input.coverAssetId) {
        await claimAssets(tx, [{ id: input.coverAssetId, purpose: "cover" }]);
      }
      const publishing = input.status === "published" && current.status !== "published";
      if (publishing && !(await publishableIds(tx, [id])).has(id)) throw notPublishable();
      if (input.slug) chooseSlug(input.slug, "", await takenSlugs(tx, id));
      await tx
        .update(downloads)
        .set({
          ...input,
          publishedAt: current.publishedAt ?? (publishing ? new Date() : null),
          updatedAt: new Date(),
        })
        .where(eq(downloads.id, id));
      const removed = await tombstoneUnused(tx, [replaced ? current.coverAssetId : null]);
      return { download: await detail(tx, id), doomed: removed };
    }),
  );
  await purgeNow(doomed);
  return download;
}

/** Deletes the rows (versions, files and screenshots cascade) and tombstones what they owned. */
async function removeDownloads(tx: Tx, rows: DownloadRow[]): Promise<string[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const files = await tx
    .select({ assetId: downloadFiles.assetId })
    .from(downloadFiles)
    .innerJoin(downloadVersions, eq(downloadVersions.id, downloadFiles.versionId))
    .where(inArray(downloadVersions.downloadId, ids));
  const shots = await tx
    .select({ assetId: downloadScreenshots.assetId })
    .from(downloadScreenshots)
    .where(inArray(downloadScreenshots.downloadId, ids));
  await tx.delete(downloads).where(inArray(downloads.id, ids));
  return tombstoneUnused(tx, [
    ...rows.map((r) => r.coverAssetId),
    ...files.map((f) => f.assetId),
    ...shots.map((s) => s.assetId),
  ]);
}

export async function deleteDownload(id: string): Promise<void> {
  const doomed = await transaction(async (tx) =>
    removeDownloads(tx, [await lockDownload(tx, id)]),
  );
  await purgeNow(doomed);
}

export async function reorderDownloads(ids: string[]): Promise<void> {
  await transaction((tx) => reorderRows(tx, downloads, order, ids));
}

export async function bulkDownloads(input: DownloadBulk): Promise<BulkResult> {
  const { result, doomed } = await transaction(async (tx) => {
    const { ids, action } = input;
    const rows = ids.length
      ? await tx
          .select()
          .from(downloads)
          .where(inArray(downloads.id, ids))
          .orderBy(asc(downloads.id))
          .for("update")
      : [];
    const found = new Set(rows.map((r) => r.id));
    const skipped = ids.filter((id) => !found.has(id)).map((id) => ({ id, reason: "not_found" }));

    let targets = rows;
    if (action === "publish") {
      const ready = await publishableIds(tx, [...found]);
      const allowed = (row: DownloadRow) => row.status === "published" || ready.has(row.id);
      targets = rows.filter(allowed);
      for (const row of rows) {
        if (!allowed(row)) skipped.push({ id: row.id, reason: "not_publishable" });
      }
    }
    if (action === "set-category") await assertCategory(tx, input.categoryId, "download");

    let removed: string[] = [];
    if (action === "delete") {
      removed = await removeDownloads(tx, targets);
    } else {
      const changes = {
        publish: { status: "published" as const },
        unpublish: { status: "draft" as const },
        "set-category": { categoryId: input.categoryId ?? null },
      }[action];
      for (const row of targets) {
        await tx
          .update(downloads)
          .set({
            ...changes,
            publishedAt: row.publishedAt ?? (action === "publish" ? new Date() : null),
            updatedAt: new Date(),
          })
          .where(eq(downloads.id, row.id));
      }
    }
    return { result: { updated: targets.length, skipped }, doomed: removed };
  });
  await purgeNow(doomed);
  return result;
}

const touch = (tx: Tx, id: string) =>
  tx.update(downloads).set({ updatedAt: new Date() }).where(eq(downloads.id, id));

/** `assetIds` is the complete ordered list; screenshots no longer in it are deleted. */
export async function setScreenshots(
  downloadId: string,
  assetIds: string[],
): Promise<DownloadDetailDTO> {
  const { download, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      await lockDownload(tx, downloadId);
      const existing = await tx
        .select()
        .from(downloadScreenshots)
        .where(eq(downloadScreenshots.downloadId, downloadId));
      const byAsset = new Map(existing.map((s) => [s.assetId, s]));
      await claimAssets(
        tx,
        assetIds
          .filter((id) => !byAsset.has(id))
          .map((id) => ({ id, purpose: "screenshot" as const })),
      );
      const keep = new Set(assetIds);
      const removedRows = existing.filter((s) => !keep.has(s.assetId));
      if (removedRows.length > 0) {
        await tx.delete(downloadScreenshots).where(
          inArray(
            downloadScreenshots.id,
            removedRows.map((s) => s.id),
          ),
        );
      }
      for (const [sortOrder, assetId] of assetIds.entries()) {
        const row = byAsset.get(assetId);
        if (row) {
          await tx
            .update(downloadScreenshots)
            .set({ sortOrder })
            .where(eq(downloadScreenshots.id, row.id));
        } else {
          await tx.insert(downloadScreenshots).values({ downloadId, assetId, sortOrder });
        }
      }
      await touch(tx, downloadId);
      const removed = await tombstoneUnused(
        tx,
        removedRows.map((s) => s.assetId),
      );
      return { download: await detail(tx, downloadId), doomed: removed };
    }),
  );
  await purgeNow(doomed);
  return download;
}

const unsetCurrent = (tx: Tx, downloadId: string) =>
  tx
    .update(downloadVersions)
    .set({ isCurrent: false })
    .where(and(eq(downloadVersions.downloadId, downloadId), eq(downloadVersions.isCurrent, true)));

export async function createVersion(
  downloadId: string,
  input: VersionCreate,
): Promise<DownloadDetailDTO> {
  return guardUnique(() =>
    transaction(async (tx) => {
      await lockDownload(tx, downloadId);
      const { makeCurrent = true, ...values } = input;
      if (makeCurrent) await unsetCurrent(tx, downloadId);
      await tx.insert(downloadVersions).values({ ...values, downloadId, isCurrent: makeCurrent });
      await touch(tx, downloadId);
      return detail(tx, downloadId);
    }),
  );
}

/** Locks the parent download first, so all changes below one download run one at a time. */
async function lockVersion(tx: Tx, versionId: string): Promise<DownloadVersionRow> {
  const find = async () =>
    (await tx.select().from(downloadVersions).where(eq(downloadVersions.id, versionId)))[0];
  const before = await find();
  if (!before) throw notFound("version");
  await lockDownload(tx, before.downloadId);
  const version = await find();
  if (!version) throw notFound("version");
  return version;
}

export async function updateVersion(
  versionId: string,
  input: VersionUpdate,
): Promise<DownloadDetailDTO> {
  return guardUnique(() =>
    transaction(async (tx) => {
      const { downloadId } = await lockVersion(tx, versionId);
      if (input.isCurrent) await unsetCurrent(tx, downloadId);
      if (Object.values(input).some((value) => value !== undefined)) {
        await tx.update(downloadVersions).set(input).where(eq(downloadVersions.id, versionId));
        await touch(tx, downloadId);
      }
      return detail(tx, downloadId);
    }),
  );
}

export async function deleteVersion(versionId: string): Promise<DownloadDetailDTO> {
  const { download, doomed } = await transaction(async (tx) => {
    const version = await lockVersion(tx, versionId);
    const { downloadId } = version;
    const files = await tx
      .select({ assetId: downloadFiles.assetId })
      .from(downloadFiles)
      .where(eq(downloadFiles.versionId, versionId));
    await tx.delete(downloadVersions).where(eq(downloadVersions.id, versionId));
    if (version.isCurrent) {
      const [latest] = await tx
        .select({ id: downloadVersions.id })
        .from(downloadVersions)
        .where(eq(downloadVersions.downloadId, downloadId))
        .orderBy(...versionOrder)
        .limit(1);
      if (latest) {
        await tx
          .update(downloadVersions)
          .set({ isCurrent: true })
          .where(eq(downloadVersions.id, latest.id));
      }
    }
    await touch(tx, downloadId);
    const removed = await tombstoneUnused(
      tx,
      files.map((f) => f.assetId),
    );
    return { download: await detail(tx, downloadId), doomed: removed };
  });
  await purgeNow(doomed);
  return download;
}

const unsetPrimary = (tx: Tx, versionId: string) =>
  tx.update(downloadFiles).set({ isPrimary: false }).where(eq(downloadFiles.versionId, versionId));

export async function createFile(versionId: string, input: FileCreate): Promise<DownloadDetailDTO> {
  return guardUnique(() =>
    transaction(async (tx) => {
      const { downloadId } = await lockVersion(tx, versionId);
      await claimAssets(tx, [{ id: input.assetId, purpose: "download-file" }]);
      const [{ count } = { count: 0 }] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(downloadFiles)
        .where(eq(downloadFiles.versionId, versionId));
      const isPrimary = count === 0 || input.isPrimary === true;
      if (isPrimary) await unsetPrimary(tx, versionId);
      const sortOrder = await nextSortOrder(
        tx,
        downloadFiles,
        "end",
        eq(downloadFiles.versionId, versionId),
      );
      await tx.insert(downloadFiles).values({ ...input, versionId, isPrimary, sortOrder });
      await touch(tx, downloadId);
      return detail(tx, downloadId);
    }),
  );
}

export async function reorderFiles(versionId: string, ids: string[]): Promise<DownloadDetailDTO> {
  return transaction(async (tx) => {
    const { downloadId } = await lockVersion(tx, versionId);
    await reorderRows(tx, downloadFiles, fileOrder, ids, eq(downloadFiles.versionId, versionId));
    await touch(tx, downloadId);
    return detail(tx, downloadId);
  });
}

async function lockFile(tx: Tx, fileId: string) {
  const find = async () =>
    (await tx.select().from(downloadFiles).where(eq(downloadFiles.id, fileId)))[0];
  const before = await find();
  if (!before) throw notFound("file");
  const { downloadId } = await lockVersion(tx, before.versionId);
  const file = await find();
  if (!file) throw notFound("file");
  return { file, downloadId };
}

export async function updateFile(fileId: string, input: FileUpdate): Promise<DownloadDetailDTO> {
  const { download, doomed } = await guardUnique(() =>
    transaction(async (tx) => {
      const { file, downloadId } = await lockFile(tx, fileId);
      const replaced = input.assetId !== undefined && input.assetId !== file.assetId;
      if (replaced) {
        await claimAssets(tx, [{ id: input.assetId as string, purpose: "download-file" }]);
      }
      if (input.isPrimary) await unsetPrimary(tx, file.versionId);
      if (Object.values(input).some((value) => value !== undefined)) {
        await tx.update(downloadFiles).set(input).where(eq(downloadFiles.id, fileId));
        await touch(tx, downloadId);
      }
      const removed = await tombstoneUnused(tx, [replaced ? file.assetId : null]);
      return { download: await detail(tx, downloadId), doomed: removed };
    }),
  );
  await purgeNow(doomed);
  return download;
}

export async function deleteFile(fileId: string): Promise<DownloadDetailDTO> {
  const { download, doomed } = await transaction(async (tx) => {
    const { file, downloadId } = await lockFile(tx, fileId);
    await tx.delete(downloadFiles).where(eq(downloadFiles.id, fileId));
    if (file.isPrimary) {
      const [first] = await tx
        .select({ id: downloadFiles.id })
        .from(downloadFiles)
        .where(eq(downloadFiles.versionId, file.versionId))
        .orderBy(...fileOrder)
        .limit(1);
      if (first) {
        await tx
          .update(downloadFiles)
          .set({ isPrimary: true })
          .where(eq(downloadFiles.id, first.id));
      }
    }
    await touch(tx, downloadId);
    const removed = await tombstoneUnused(tx, [file.assetId]);
    return { download: await detail(tx, downloadId), doomed: removed };
  });
  await purgeNow(doomed);
  return download;
}
