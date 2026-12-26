import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  findDownloadPageSlug,
  findPublicFile,
  isUncounted,
  recordDownload,
  type PublicFile,
} from "@/lib/content/file-download";
import { peekRateLimit, takeRateLimit } from "@/lib/content/rate-limit";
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

// Per address, by the minute and by the hour; the last figure is for everyone together.
const RATE = { limit: 20, windowSeconds: 60, longer: { limit: 120, windowSeconds: 60 * 60 }, globalLimit: 600 };
// The page's pre-checks have room to spare, so that the download's own budget is what refuses.
const CHECK_RATE = { ...RATE, limit: 40, longer: { limit: 240, windowSeconds: 60 * 60 } };

/** Why a download was refused, as the public page reads it from its address. */
type Refusal = "rate" | "gone" | "down";

/** A visitor following the link is taken back to the page; everyone else gets the JSON. */
async function refuse(req: NextRequest, fileId: string, why: Refusal, json: NextResponse) {
  if (req.method !== "GET" || !req.headers.get("accept")?.includes("text/html")) return json;
  let slug: string | null = null;
  if (z.uuid().safeParse(fileId).success && isDbConfigured()) {
    slug = await findDownloadPageSlug(fileId).catch(() => null);
  }
  const headers = new Headers(json.headers);
  headers.delete("content-type");
  headers.set("Location", `${slug ? `/downloads/${slug}` : "/downloads"}?refused=${why}`);
  return new Response(null, { status: 303, headers });
}

/** Both budgets for a pre-check: its own, and whether the download after it would be let in. */
async function checkRate(ip: string) {
  const own = await takeRateLimit("download-check", ip, CHECK_RATE);
  return own.allowed ? peekRateLimit("download-file", ip, RATE) : own;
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
  const unavailable = () =>
    refuse(req, rawId, "down", failure(503, "unavailable", "Downloads are not available right now."));
  const id = z.uuid().safeParse(rawId);
  const missing = () => refuse(req, rawId, "gone", failure(404, "not_found", "No such file."));
  if (!id.success) return missing();
  if (!isDbConfigured()) return unavailable();
  try {
    const ip = clientIp(req.headers);
    // The public page asks with HEAD before it navigates, so the two have separate budgets.
    const rate = count ? await takeRateLimit("download-file", ip, RATE) : await checkRate(ip);
    if (!rate.allowed) {
      const limited = failure(429, "rate_limited", "Too many downloads. Please try again later.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return refuse(req, rawId, "rate", limited);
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

export async function GET(req: NextRequest, props: { params: Promise<{ fileId: string }> }) {
  const params = await props.params;
  return serve(req, params.fileId, true);
}

export async function HEAD(req: NextRequest, props: { params: Promise<{ fileId: string }> }) {
  const params = await props.params;
  return serve(req, params.fileId, false);
}
