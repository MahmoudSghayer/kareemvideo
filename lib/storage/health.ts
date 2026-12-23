import "server-only";
import { randomUUID } from "node:crypto";
import {
  DeleteObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getStorage, type Storage } from "./client";
import { presignSinglePut, UPLOAD_CACHE_CONTROL } from "./presign";

export interface Check {
  ok: boolean;
  error?: string;
}

export interface StorageHealth {
  configured: boolean;
  publicBucket: Check;
  privateBucket: Check;
  publicUrl: Check;
  presignedUpload: Check;
}

function failure(error: unknown): Check {
  const e = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  const status = e.$metadata?.httpStatusCode;
  return { ok: false, error: `${e.name ?? "Error"}${status ? ` (HTTP ${status})` : ""}` };
}

async function checkBucket({ s3 }: Storage, Bucket: string): Promise<Check> {
  try {
    await s3.send(new HeadBucketCommand({ Bucket }), { abortSignal: AbortSignal.timeout(8000) });
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

async function checkPublicUrl({ s3, env }: Storage): Promise<Check> {
  const body = randomUUID();
  const Key = `${env.keyPrefix}_health/${body}.txt`;
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket: env.publicBucket,
        Key,
        Body: body,
        ContentType: "text/plain",
      }),
      { abortSignal: AbortSignal.timeout(8000) },
    );
    try {
      const response = await fetch(`${env.publicBaseUrl}/${Key}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
      return (await response.text()) === body
        ? { ok: true }
        : { ok: false, error: "The URL does not serve the public bucket" };
    } finally {
      await s3.send(new DeleteObjectCommand({ Bucket: env.publicBucket, Key }));
    }
  } catch (error) {
    return failure(error);
  }
}

/** Uploads the way a browser would, to prove presigned PUTs work against this account. */
async function checkPresignedUpload({ s3, env }: Storage): Promise<Check> {
  const body = Buffer.from(randomUUID());
  const object = { Bucket: env.publicBucket, Key: `${env.keyPrefix}_health/${body}-put.txt` };
  try {
    const url = await presignSinglePut(s3, {
      ...object,
      ContentType: "text/plain",
      ContentLength: body.length,
    });
    try {
      const response = await fetch(url, {
        method: "PUT",
        headers: {
          "Content-Type": "text/plain",
          "Cache-Control": UPLOAD_CACHE_CONTROL,
          "If-None-Match": "*",
        },
        body: new Uint8Array(body),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
      const head = await s3.send(new HeadObjectCommand(object), {
        abortSignal: AbortSignal.timeout(8000),
      });
      return head.ContentLength === body.length
        ? { ok: true }
        : { ok: false, error: "The stored object has the wrong size" };
    } finally {
      await s3.send(new DeleteObjectCommand(object), { abortSignal: AbortSignal.timeout(8000) });
    }
  } catch (error) {
    return failure(error);
  }
}

export async function checkStorage(): Promise<StorageHealth> {
  let storage: Storage;
  try {
    storage = getStorage();
  } catch (error) {
    const check = failure(error);
    return {
      configured: false,
      publicBucket: check,
      privateBucket: check,
      publicUrl: check,
      presignedUpload: check,
    };
  }
  const [publicBucket, privateBucket, publicUrl, presignedUpload] = await Promise.all([
    checkBucket(storage, storage.env.publicBucket),
    checkBucket(storage, storage.env.privateBucket),
    checkPublicUrl(storage),
    checkPresignedUpload(storage),
  ]);
  return { configured: true, publicBucket, privateBucket, publicUrl, presignedUpload };
}
