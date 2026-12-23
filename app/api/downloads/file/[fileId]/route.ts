import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  findPublicFile,
  isUncounted,
  recordDownload,
  type PublicFile,
} from "@/lib/content/file-download";
import { takeRateLimit } from "@/lib/content/rate-limit";
import { isDbConfigured } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { clientIp, UNKNOWN_ADDRESS } from "@/lib/http/request";
import { presignDownload, storedObject } from "@/lib/storage/assets";
import { StorageNotConfiguredError } from "@/lib/storage/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Without a limit a storage that never replies holds the function until the platform kills it.
const STORAGE_TIMEOUT_MS = 3000;

const PRIVATE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function failure(status: number, code: string, message: string, extra: Record<string, number> = {}) {
  const headers: Record<string, string> = { ...PRIVATE_HEADERS };
  if (extra.retryAfterSeconds) headers["Retry-After"] = String(extra.retryAfterSeconds);
  return NextResponse.json({ ok: false, error: { code, message, ...extra } }, { status, headers });
}

async function recordOncePerHour(file: PublicFile, ip: string): Promise<void> {
  if (ip === UNKNOWN_ADDRESS) return recordDownload(file);
  const first = await takeRateLimit(`download-count:${file.fileId}`, ip, {
    limit: 1,
    windowSeconds: 60 * 60,
  });
  if (first.allowed) await recordDownload(file);
}

async function serve(req: NextRequest, rawId: string, count: boolean): Promise<Response> {
  const unavailable = () => failure(503, "unavailable", "Downloads are not available right now.");
  const id = z.uuid().safeParse(rawId);
  const missing = () => failure(404, "not_found", "No such file.");
  if (!id.success) return missing();
  if (!isDbConfigured()) return unavailable();
  try {
    const ip = clientIp(req.headers);
    // The public page asks with HEAD before it navigates, so the two have separate budgets.
    const bucket = count ? "download-file" : "download-check";
    const rate = await takeRateLimit(bucket, ip, {
      limit: 60,
      windowSeconds: 60,
      globalLimit: 600,
    });
    if (!rate.allowed) {
      return failure(429, "rate_limited", "Too many downloads. Try again shortly.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      });
    }
    const file = await findPublicFile(id.data);
    if (!file) return missing();
    const { storageKey, etag } = file.asset;
    // The pre-check always asks storage, so the page can refuse instead of leaving for a dead
    // address. The download itself asks only when there is a recorded ETag to compare.
    if (etag || !count) {
      const stored = await storedObject(file.asset.bucket, storageKey, {
        timeoutMs: STORAGE_TIMEOUT_MS,
      });
      if (!stored || (etag && stored.ETag !== etag)) {
        console.error(`[downloads] refused: asset ${file.asset.id} is gone or has changed`);
        return unavailable();
      }
    }
    const url = await presignDownload(file.asset, { filename: file.asset.originalName });
    if (count && !isUncounted(req.headers)) await recordOncePerHour(file, ip);
    return NextResponse.redirect(url, { status: 302, headers: PRIVATE_HEADERS });
  } catch (error) {
    if (!(error instanceof StorageNotConfiguredError)) {
      console.error("[downloads]", describeError(error));
    }
    return unavailable();
  }
}

export function GET(req: NextRequest, { params }: { params: { fileId: string } }) {
  return serve(req, params.fileId, true);
}

export function HEAD(req: NextRequest, { params }: { params: { fileId: string } }) {
  return serve(req, params.fileId, false);
}
