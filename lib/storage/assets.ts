import "server-only";
import {
  AbortMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NoSuchUpload,
  PutBucketCorsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, type Db, type Tx } from "@/lib/db/client";
import {
  downloadFiles,
  downloadScreenshots,
  mediaAssets,
  storageTombstones,
  type MediaAssetRow,
} from "@/lib/db/schema";
import { getStorageEnv } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { bucketName, getStorage } from "./client";
import { CorsNotPermittedError, type CorsRule } from "./errors";
import { sanitizeFilename } from "./keys";
import { LINK_GRACE_SECONDS } from "./presign";

export interface AssetDTO {
  id: string;
  bucket: "public" | "private";
  purpose: string;
  kind: "image" | "video" | "document" | "archive" | "code" | "other";
  originalName: string;
  mimeType: string;
  ext: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  blurDataUrl: string | null;
  url: string | null;
  status: "pending" | "ready" | "deleting";
  /** The stored file changed after it was verified and was removed; it must be uploaded again. */
  broken: boolean;
  createdAt: string;
}

export function publicUrlFor(
  asset: Pick<MediaAssetRow, "bucket" | "status" | "storageKey" | "brokenAt">,
): string | null {
  const env = getStorageEnv();
  if (!env || asset.bucket !== "public" || asset.status !== "ready" || asset.brokenAt) return null;
  return `${env.publicBaseUrl}/${asset.storageKey.split("/").map(encodeURIComponent).join("/")}`;
}

export function toAssetDTO(row: MediaAssetRow): AssetDTO {
  return {
    id: row.id,
    bucket: row.bucket,
    purpose: row.purpose,
    kind: row.kind,
    originalName: row.originalName,
    mimeType: row.mimeType,
    ext: row.ext,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    durationSeconds: row.durationSeconds,
    blurDataUrl: row.blurDataUrl,
    url: publicUrlFor(row),
    status: row.status,
    broken: row.brokenAt !== null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Tombstones assets. Rows in `download_files` / `download_screenshots` that reference them must
 * be removed in the same transaction, or the purge will refuse to delete the object.
 */
export async function markAssetsDeleting(tx: Db | Tx, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.update(mediaAssets).set({ status: "deleting" }).where(inArray(mediaAssets.id, ids));
}

async function isStillReferenced(assetId: string): Promise<boolean> {
  const db = getDb();
  const [file] = await db
    .select({ id: downloadFiles.id })
    .from(downloadFiles)
    .where(eq(downloadFiles.assetId, assetId))
    .limit(1);
  if (file) return true;
  const [shot] = await db
    .select({ id: downloadScreenshots.id })
    .from(downloadScreenshots)
    .where(eq(downloadScreenshots.assetId, assetId))
    .limit(1);
  return shot !== undefined;
}

/** The object as storage holds it now, or null when there is none. */
export async function storedObject(
  bucket: "public" | "private",
  key: string,
  { timeoutMs }: { timeoutMs?: number } = {},
) {
  const { s3, env } = getStorage();
  try {
    return await s3.send(new HeadObjectCommand({ Bucket: bucketName(env, bucket), Key: key }), {
      abortSignal: timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const { name } = error as { name?: string };
    if (name === "NotFound" || name === "NoSuchKey") return null;
    throw error;
  }
}

export async function deleteObject(bucket: "public" | "private", key: string): Promise<void> {
  const { s3, env } = getStorage();
  await s3.send(new DeleteObjectCommand({ Bucket: bucketName(env, bucket), Key: key }));
}

async function removeAsset(asset: MediaAssetRow): Promise<void> {
  // The database would refuse the row delete afterwards, so never drop an object still in use.
  if (await isStillReferenced(asset.id)) throw new Error("Asset is still referenced");
  const { s3, env } = getStorage();
  const target = { Bucket: bucketName(env, asset.bucket), Key: asset.storageKey };
  if (asset.uploadId) {
    try {
      await s3.send(new AbortMultipartUploadCommand({ ...target, UploadId: asset.uploadId }));
    } catch (error) {
      if (!(error instanceof NoSuchUpload) && (error as Error).name !== "NoSuchUpload") {
        throw error;
      }
    }
  }
  await deleteObject(asset.bucket, asset.storageKey);
  const linkDeadAt = (asset.linkExpiresAt?.getTime() ?? 0) + LINK_GRACE_SECONDS * 1000;
  if (linkDeadAt > Date.now()) {
    await getDb()
      .insert(storageTombstones)
      .values({
        bucket: asset.bucket,
        storageKey: asset.storageKey,
        deleteAfter: new Date(linkDeadAt),
      })
      .onConflictDoNothing();
  }
  await getDb()
    .delete(mediaAssets)
    .where(and(eq(mediaAssets.id, asset.id), eq(mediaAssets.status, "deleting")));
}

/** Purges specific tombstones (or the oldest `limit`). Failures stay `deleting` for a retry. */
export async function purgeDeletingAssets(
  limit = 100,
  ids?: string[],
): Promise<{ purged: number; failed: number }> {
  const db = getDb();
  const rows = await db
    .select()
    .from(mediaAssets)
    .where(
      and(eq(mediaAssets.status, "deleting"), ids ? inArray(mediaAssets.id, ids) : undefined),
    )
    .orderBy(asc(mediaAssets.updatedAt))
    .limit(limit);
  let purged = 0;
  let failed = 0;
  for (const asset of rows) {
    try {
      await removeAsset(asset);
      purged++;
    } catch (error) {
      failed++;
      console.error(`[storage] purge of asset ${asset.id} failed:`, describeError(error));
      // Send it to the back of the queue so one stuck object cannot starve the rest.
      await db
        .update(mediaAssets)
        .set({ updatedAt: new Date() })
        .where(eq(mediaAssets.id, asset.id));
    }
  }
  return { purged, failed };
}

export function attachmentDisposition(filename: string): string {
  const name = sanitizeFilename(filename) || "download";
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  if (ascii === name) return `attachment; filename="${ascii}"`;
  const encoded = encodeURIComponent(name).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export async function presignDownload(
  asset: Pick<MediaAssetRow, "bucket" | "status" | "storageKey" | "originalName" | "brokenAt">,
  { filename = asset.originalName, expiresInSeconds = 300 } = {},
): Promise<string> {
  if (asset.bucket !== "private" || asset.status !== "ready" || asset.brokenAt) {
    throw new Error("Only ready private assets can be presigned for download");
  }
  const { s3, env } = getStorage();
  return getSignedUrl(
    s3,
    new GetObjectCommand({
      Bucket: env.privateBucket,
      Key: asset.storageKey,
      ResponseContentDisposition: attachmentDisposition(filename),
      ResponseContentType: "application/octet-stream",
      ResponseCacheControl: "private, no-store",
    }),
    { expiresIn: expiresInSeconds },
  );
}

export function corsRulesFor(origins: string[]): CorsRule[] {
  return [
    {
      AllowedOrigins: origins,
      AllowedMethods: ["GET", "PUT", "HEAD"],
      AllowedHeaders: ["*"],
      ExposeHeaders: ["ETag"],
      MaxAgeSeconds: 3600,
    },
  ];
}

/** Replaces the CORS rules of both buckets. */
export async function applyBucketCors(origins: string[]): Promise<void> {
  const { s3, env } = getStorage();
  const CORSRules = corsRulesFor(origins);
  for (const Bucket of [env.publicBucket, env.privateBucket]) {
    try {
      await s3.send(new PutBucketCorsCommand({ Bucket, CORSConfiguration: { CORSRules } }));
    } catch (error) {
      // Object-scoped R2 tokens cannot change bucket settings.
      const { name, $metadata } = error as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (name === "AccessDenied" || $metadata?.httpStatusCode === 403) {
        throw new CorsNotPermittedError(CORSRules);
      }
      throw error;
    }
  }
}
