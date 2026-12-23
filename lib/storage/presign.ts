import "server-only";
import { PutObjectCommand, type S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const SINGLE_URL_LIFETIME_SECONDS = 15 * 60;
/** Part URLs also die with their upload id, so they can outlive a single PUT URL. */
export const PART_URL_LIFETIME_SECONDS = 60 * 60;

/** A PUT URL that only accepts exactly this content type and length. */
export function presignSinglePut(
  s3: S3Client,
  object: { Bucket: string; Key: string; ContentType: string; ContentLength: number },
): Promise<string> {
  const signed = new Set(["content-type", "content-length"]);
  return getSignedUrl(s3, new PutObjectCommand(object), {
    expiresIn: SINGLE_URL_LIFETIME_SECONDS,
    signableHeaders: signed,
    unhoistableHeaders: signed,
  });
}
