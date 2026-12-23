import "server-only";

export interface StorageEnv {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBucket: string;
  privateBucket: string;
  publicBaseUrl: string;
  keyPrefix: string;
}

export interface UploadLimitsEnv {
  imageBytes: number;
  videoBytes: number;
  downloadBytes: number;
}

const MIN_SETUP_TOKEN_LENGTH = 24;
const MB = 1024 * 1024;

function read(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

export function getDatabaseUrl(): string | null {
  return read("DATABASE_URL");
}

/** PEM text or base64 of it, for providers with their own certificate authority. */
export function getDatabaseCaCertificate(): string | null {
  return read("DATABASE_CA_CERT");
}

/** For migrate and seed only: some poolers cannot run DDL. */
export function getScriptDatabaseUrl(): string | null {
  return read("DIRECT_DATABASE_URL") ?? getDatabaseUrl();
}

export function isDbConfigured(): boolean {
  return getDatabaseUrl() !== null;
}

export function getStorageEnv(): StorageEnv | null {
  const accountId = read("R2_ACCOUNT_ID");
  const endpoint =
    read("R2_ENDPOINT") ?? (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : null);
  const accessKeyId = read("R2_ACCESS_KEY_ID");
  const secretAccessKey = read("R2_SECRET_ACCESS_KEY");
  const publicBucket = read("R2_PUBLIC_BUCKET");
  const privateBucket = read("R2_PRIVATE_BUCKET");
  const publicBaseUrl = read("R2_PUBLIC_BASE_URL");
  if (
    !endpoint ||
    !accessKeyId ||
    !secretAccessKey ||
    !publicBucket ||
    !privateBucket ||
    !publicBaseUrl
  ) {
    return null;
  }
  const prefix = (read("R2_KEY_PREFIX") ?? "").replace(/^\/+|\/+$/g, "");
  return {
    endpoint: endpoint.replace(/\/+$/, ""),
    accessKeyId,
    secretAccessKey,
    publicBucket,
    privateBucket,
    publicBaseUrl: publicBaseUrl.replace(/\/+$/, ""),
    keyPrefix: prefix ? `${prefix}/` : "",
  };
}

export function getSetupToken(): string | null {
  const token = read("ADMIN_SETUP_TOKEN");
  return token && token.length >= MIN_SETUP_TOKEN_LENGTH ? token : null;
}

function megabytes(name: string, fallback: number): number {
  const value = Number(read(name) ?? fallback);
  return Math.floor((Number.isFinite(value) && value > 0 ? value : fallback) * MB);
}

export function getUploadLimits(): UploadLimitsEnv {
  return {
    imageBytes: megabytes("UPLOAD_MAX_IMAGE_MB", 25),
    videoBytes: megabytes("UPLOAD_MAX_VIDEO_MB", 2048),
    downloadBytes: megabytes("UPLOAD_MAX_DOWNLOAD_MB", 5120),
  };
}
