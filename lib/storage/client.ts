import "server-only";
import { S3Client } from "@aws-sdk/client-s3";
import { getStorageEnv, type StorageEnv } from "@/lib/env";
import { StorageNotConfiguredError } from "./errors";

export { StorageNotConfiguredError };

export interface Storage {
  s3: S3Client;
  env: StorageEnv;
}

let cached: { key: string; s3: S3Client } | undefined;

export function getStorage(): Storage {
  const env = getStorageEnv();
  if (!env) throw new StorageNotConfiguredError();
  const key = `${env.endpoint}\n${env.accessKeyId}\n${env.secretAccessKey}`;
  if (cached?.key !== key) {
    cached = {
      key,
      s3: new S3Client({
        region: "auto",
        endpoint: env.endpoint,
        forcePathStyle: true,
        credentials: {
          accessKeyId: env.accessKeyId,
          secretAccessKey: env.secretAccessKey,
        },
        // R2 rejects the CRC checksum parameters newer SDKs add to presigned requests by default.
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
      }),
    };
  }
  return { s3: cached.s3, env };
}

export function bucketName(env: StorageEnv, bucket: "public" | "private"): string {
  return bucket === "public" ? env.publicBucket : env.privateBucket;
}
