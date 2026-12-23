import "server-only";
import { PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const SINGLE_URL_LIFETIME_SECONDS = 15 * 60;
/** Part URLs also die with their upload id, so they can outlive a single PUT URL. */
export const PART_URL_LIFETIME_SECONDS = 60 * 60;

/** How long after a link expires a PUT that started in time may still be landing. */
export const LINK_GRACE_SECONDS = 60 * 60;

/**
 * Set by the server on every upload. It has to be explicit: a request carrying If-None-Match gets
 * `Cache-Control: no-cache` added by the browser otherwise, and storage would keep that.
 */
export const UPLOAD_CACHE_CONTROL = "public, max-age=14400";

/** A PUT URL for exactly this content type and length, which can only create the object. */
export function presignSinglePut(
  s3: S3Client,
  object: { Bucket: string; Key: string; ContentType: string; ContentLength: number },
): Promise<string> {
  const signed = new Set(["content-type", "content-length", "cache-control", "if-none-match"]);
  const command = new PutObjectCommand({
    ...object,
    CacheControl: UPLOAD_CACHE_CONTROL,
    IfNoneMatch: "*",
  });
  return getSignedUrl(s3, command, {
    expiresIn: SINGLE_URL_LIFETIME_SECONDS,
    signableHeaders: signed,
    unhoistableHeaders: signed,
  });
}
