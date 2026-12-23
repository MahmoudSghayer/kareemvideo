import "server-only";
import { randomUUID } from "node:crypto";
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  GetObjectCommand,
  ListPartsCommand,
  UploadPartCommand,
  type Part,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { mediaAssets, type MediaAssetRow } from "@/lib/db/schema";
import { getUploadLimits } from "@/lib/env";
import { HttpError } from "@/lib/http/errors";
import {
  markAssetsDeleting,
  purgeDeletingAssets,
  storedObject,
  toAssetDTO,
  type AssetDTO,
} from "./assets";
import { bucketName, getStorage } from "./client";
import { validateUpload, type FileRuleError, type UploadPurpose } from "./file-rules";
import { buildStorageKey, sanitizeFilename } from "./keys";
import { partLength, planMultipart, SINGLE_UPLOAD_MAX_BYTES } from "./multipart";
import {
  PART_URL_LIFETIME_SECONDS,
  presignSinglePut,
  UPLOAD_CACHE_CONTROL,
  SINGLE_URL_LIFETIME_SECONDS,
} from "./presign";
import { assetIdSchema } from "./schemas";
import { matchesSignature, SNIFF_BYTES } from "./sniff";

export interface UploadMeta {
  width?: number;
  height?: number;
  durationSeconds?: number;
  blurDataUrl?: string;
}

export type UploadInstructions =
  | { mode: "single"; url: string; headers: Record<string, string>; expiresAt: string }
  | { mode: "multipart"; partSize: number; partCount: number; expiresAt: string };

const RULE_ERRORS: Record<FileRuleError, [status: number, message: string]> = {
  unsupported_type: [415, "That file type is not allowed here."],
  mime_mismatch: [415, "The file's type does not match its extension."],
  too_large: [413, "The file is too large."],
  empty_file: [400, "The file is empty."],
  bad_filename: [400, "That file name cannot be used."],
};

const expiresIn = (seconds: number) => new Date(Date.now() + seconds * 1000).toISOString();

export async function createUpload(input: {
  purpose: UploadPurpose;
  filename: string;
  contentType: string;
  size: number;
  meta?: UploadMeta;
}): Promise<{ asset: AssetDTO; upload: UploadInstructions }> {
  const { s3, env } = getStorage();
  const file = validateUpload(input, getUploadLimits());
  if (!file.ok) {
    const [status, message] = RULE_ERRORS[file.error];
    throw new HttpError(status, file.error, message);
  }

  const id = randomUUID();
  const originalName = sanitizeFilename(input.filename);
  const storageKey = buildStorageKey({
    prefix: env.keyPrefix,
    folder: file.folder,
    assetId: id,
    filename: originalName,
  });
  const layout = input.size > SINGLE_UPLOAD_MAX_BYTES ? planMultipart(input.size) : null;

  const db = getDb();
  const [row] = await db
    .insert(mediaAssets)
    .values({
      ...input.meta,
      id,
      bucket: file.bucket,
      storageKey,
      purpose: input.purpose,
      kind: file.kind,
      originalName,
      mimeType: file.mimeType,
      ext: file.ext,
      sizeBytes: input.size,
      partSize: layout?.partSize,
      partCount: layout?.partCount,
      linkExpiresAt: layout ? null : new Date(Date.now() + SINGLE_URL_LIFETIME_SECONDS * 1000),
    })
    .returning();
  const asset = toAssetDTO(row as MediaAssetRow);
  const target = { Bucket: bucketName(env, file.bucket), Key: storageKey };

  if (!layout) {
    const url = await presignSinglePut(s3, {
      ...target,
      ContentType: file.mimeType,
      ContentLength: input.size,
    });
    return {
      asset,
      upload: {
        mode: "single",
        url,
        headers: {
          "Content-Type": file.mimeType,
          "Cache-Control": UPLOAD_CACHE_CONTROL,
          "If-None-Match": "*",
        },
        expiresAt: expiresIn(SINGLE_URL_LIFETIME_SECONDS),
      },
    };
  }

  let uploadId: string | undefined;
  try {
    const created = await s3.send(
      new CreateMultipartUploadCommand({
        ...target,
        ContentType: file.mimeType,
        CacheControl: UPLOAD_CACHE_CONTROL,
      }),
    );
    uploadId = created.UploadId;
    if (!uploadId) throw new Error("Storage returned no upload id");
    await db.update(mediaAssets).set({ uploadId }).where(eq(mediaAssets.id, id));
  } catch (error) {
    if (uploadId) {
      await s3.send(new AbortMultipartUploadCommand({ ...target, UploadId: uploadId }));
    }
    await db.delete(mediaAssets).where(eq(mediaAssets.id, id));
    throw error;
  }
  const expiresAt = expiresIn(PART_URL_LIFETIME_SECONDS);
  return { asset, upload: { mode: "multipart", ...layout, expiresAt } };
}

async function findAsset(assetId: string): Promise<MediaAssetRow | undefined> {
  const [row] = await getDb().select().from(mediaAssets).where(eq(mediaAssets.id, assetId));
  return row;
}

const notFound = () => new HttpError(404, "not_found", "No such upload.");

export async function signParts(
  assetId: string,
  partNumbers: number[],
): Promise<{ parts: { partNumber: number; url: string; size: number }[] }> {
  const asset = await findAsset(assetId);
  if (!asset) throw notFound();
  const { uploadId, partSize, partCount } = asset;
  if (asset.status !== "pending" || !uploadId || !partSize || !partCount) {
    throw new HttpError(409, "not_multipart", "This upload is not accepting parts.");
  }
  if (partNumbers.some((n) => n > partCount)) {
    throw new HttpError(400, "bad_part_number", "Part number out of range.");
  }
  const { s3, env } = getStorage();
  const signed = new Set(["content-length"]);
  const parts = await Promise.all(
    partNumbers.map(async (partNumber) => {
      const size = partLength(partNumber, { size: asset.sizeBytes, partSize, partCount });
      const url = await getSignedUrl(
        s3,
        new UploadPartCommand({
          Bucket: bucketName(env, asset.bucket),
          Key: asset.storageKey,
          UploadId: uploadId,
          PartNumber: partNumber,
          ContentLength: size,
        }),
        {
          expiresIn: PART_URL_LIFETIME_SECONDS,
          signableHeaders: signed,
          unhoistableHeaders: signed,
        },
      );
      return { partNumber, url, size };
    }),
  );
  return { parts };
}

async function discard(assetId: string): Promise<void> {
  await markAssetsDeleting(getDb(), [assetId]);
  // If this fails the row stays `deleting`, so the object is still tracked and purged later.
  await purgeDeletingAssets(1, [assetId]);
}

const verificationFailed = () =>
  new HttpError(
    422,
    "upload_verification_failed",
    "The uploaded file did not match what was announced. Upload it again.",
  );

const canonical = (value: string) => value.trim().toLowerCase().replace(/\s*([,=])\s*/g, "$1");

/** Headers the object carries that the server did not ask for: `[name, requested, stored]`. */
function unexpectedHeaders(head: {
  ContentEncoding?: string;
  ContentDisposition?: string;
  CacheControl?: string;
}): [name: string, requested: string, stored: string][] {
  const none = "(none)";
  const found: [string, string, string][] = [];
  if (head.ContentEncoding) found.push(["Content-Encoding", none, head.ContentEncoding]);
  if (head.ContentDisposition) found.push(["Content-Disposition", none, head.ContentDisposition]);
  // Signed, so storage already refuses any other value: a difference here is how a provider
  // reports it, and only a real one may fail an upload.
  const cache = head.CacheControl;
  if (cache && canonical(cache) !== canonical(UPLOAD_CACHE_CONTROL)) {
    found.push(["Cache-Control", UPLOAD_CACHE_CONTROL, cache]);
  }
  return found;
}

const headerMismatch = (names: string[]) =>
  new HttpError(
    422,
    "upload_headers_mismatch",
    `The storage service stored different headers than were requested (${names.join(", ")}), ` +
      "so the file was not accepted.",
  );

const errorName = (error: unknown) => (error as { name?: string } | null)?.name;

async function listParts(
  bucket: string,
  key: string,
  uploadId: string,
): Promise<Part[] | null> {
  const { s3 } = getStorage();
  const parts: Part[] = [];
  let marker: string | undefined;
  try {
    do {
      const page = await s3.send(
        new ListPartsCommand({
          Bucket: bucket,
          Key: key,
          UploadId: uploadId,
          PartNumberMarker: marker,
        }),
      );
      parts.push(...(page.Parts ?? []));
      marker = page.IsTruncated ? page.NextPartNumberMarker : undefined;
    } while (marker);
  } catch (error) {
    // Gone means it was already completed (or aborted); the HEAD check decides which.
    if (errorName(error) === "NoSuchUpload") return null;
    throw error;
  }
  return parts.sort((a, b) => (a.PartNumber ?? 0) - (b.PartNumber ?? 0));
}

async function firstBytes(bucket: string, key: string): Promise<Uint8Array> {
  const object = await getStorage().s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key, Range: `bytes=0-${SNIFF_BYTES - 1}` }),
  );
  return (await object.Body?.transformToByteArray()) ?? new Uint8Array();
}

export interface UploadedPart {
  partNumber: number;
  etag: string;
}

const bareETag = (etag: string | undefined) => etag?.replace(/^W\//, "").replaceAll('"', "");

function partsMatch(stored: Part[], sent: UploadedPart[]): boolean {
  const etags = new Map(sent.map((part) => [part.partNumber, bareETag(part.etag)]));
  return (
    etags.size === stored.length &&
    stored.every((part) => etags.get(part.PartNumber ?? 0) === bareETag(part.ETag))
  );
}

const turns = new Map<string, Promise<unknown>>();

/**
 * Calls for one upload take turns on this instance, so a repeat finds the finished file.
 * Another instance can still overlap; `finishUpload` therefore destroys nothing for being absent.
 */
export function completeUpload(
  assetId: string,
  meta?: UploadMeta,
  sentParts?: UploadedPart[],
): Promise<{ asset: AssetDTO }> {
  const previous = turns.get(assetId) ?? Promise.resolve();
  const turn = previous.catch(() => {}).then(() => finishUpload(assetId, meta, sentParts));
  turns.set(assetId, turn);
  const forget = () => {
    if (turns.get(assetId) === turn) turns.delete(assetId);
  };
  void turn.then(forget, forget);
  return turn;
}

async function finishUpload(
  assetId: string,
  meta?: UploadMeta,
  sentParts?: UploadedPart[],
): Promise<{ asset: AssetDTO }> {
  const asset = await findAsset(assetId);
  if (!asset || asset.status === "deleting") throw notFound();
  if (asset.status === "ready") return { asset: toAssetDTO(asset) };

  const { s3, env } = getStorage();
  const bucket = bucketName(env, asset.bucket);

  if (asset.uploadId) {
    const parts = await listParts(bucket, asset.storageKey, asset.uploadId);
    if (parts) {
      const total = parts.reduce((sum, part) => sum + (part.Size ?? 0), 0);
      const complete =
        parts.length === asset.partCount &&
        parts.every((part, i) => part.PartNumber === i + 1) &&
        total === asset.sizeBytes;
      // Not discarded: storage also lists nothing while another instance is assembling the file.
      // The client aborts a failed upload, and stale ones are cleaned up.
      if (!complete) throw verificationFailed();
      if (!sentParts) {
        throw new HttpError(400, "validation_error", "Check the highlighted fields.", {
          fields: { parts: ["Send the ETag of every uploaded part."] },
        });
      }
      if (!partsMatch(parts, sentParts)) {
        await discard(assetId);
        throw verificationFailed();
      }
      try {
        await s3.send(
          new CompleteMultipartUploadCommand({
            Bucket: bucket,
            Key: asset.storageKey,
            UploadId: asset.uploadId,
            MultipartUpload: {
              Parts: parts.map(({ PartNumber, ETag }) => ({ PartNumber, ETag })),
            },
          }),
        );
      } catch (error) {
        // A part replaced between the listing and here.
        if (errorName(error) === "InvalidPart") {
          await discard(assetId);
          throw verificationFailed();
        }
        // A parallel `complete` got there first; the HEAD check below decides.
        if (errorName(error) !== "NoSuchUpload") throw error;
      }
    }
  }

  // The ETag is taken before the bytes are read, so a later change cannot slip in as verified.
  const head = await storedObject(asset.bucket, asset.storageKey);
  // Likewise: a multipart object that is not there may only not be there yet.
  if (!head && asset.uploadId) throw verificationFailed();
  const verified =
    head?.ContentLength === asset.sizeBytes &&
    // Public files are served as their declared type, so their bytes have to look like it.
    (asset.bucket !== "public" ||
      matchesSignature(asset.ext, await firstBytes(bucket, asset.storageKey)));
  if (!verified) {
    await discard(assetId);
    throw verificationFailed();
  }
  const unexpected = unexpectedHeaders(head);
  if (unexpected.length > 0) {
    for (const [name, requested, stored] of unexpected) {
      console.error(
        `[storage] asset ${assetId}: ${name} requested ${JSON.stringify(requested)}, ` +
          `stored ${JSON.stringify(stored.slice(0, 200))}`,
      );
    }
    await discard(assetId);
    throw headerMismatch(unexpected.map(([name]) => name));
  }

  const [ready] = await getDb()
    .update(mediaAssets)
    .set({ ...meta, status: "ready", uploadId: null, etag: head.ETag ?? null })
    .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.status, "pending")))
    .returning();
  if (ready) return { asset: toAssetDTO(ready) };
  const current = await findAsset(assetId);
  if (current?.status === "ready") return { asset: toAssetDTO(current) };
  throw notFound();
}

/** Cancels an unfinished upload. Finished assets are deleted through the content that owns them. */
export async function abortUpload(assetId: string): Promise<void> {
  const asset = await findAsset(assetId);
  if (!asset) return;
  if (asset.status === "ready") {
    throw new HttpError(409, "not_pending", "This upload has already finished.");
  }
  getStorage();
  // Conditional, so a `complete` that wins the race is not undone.
  const rows = await getDb()
    .update(mediaAssets)
    .set({ status: "deleting" })
    .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.status, asset.status)))
    .returning({ id: mediaAssets.id });
  if (rows.length === 0) {
    throw new HttpError(409, "not_pending", "This upload has already finished.");
  }
  await purgeDeletingAssets(1, [assetId]);
}

export function parseAssetId(value: string): string {
  const id = assetIdSchema.safeParse(value);
  if (!id.success) throw notFound();
  return id.data;
}
