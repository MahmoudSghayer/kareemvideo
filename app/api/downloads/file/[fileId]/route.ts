import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { findPublicFile, isUncounted, recordDownload } from "@/lib/content/file-download";
import { takeRateLimit } from "@/lib/content/rate-limit";
import { isDbConfigured } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { clientIp } from "@/lib/http/request";
import { presignDownload } from "@/lib/storage/assets";
import { StorageNotConfiguredError } from "@/lib/storage/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVATE_HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

function failure(status: number, code: string, message: string, extra: Record<string, number> = {}) {
  const headers: Record<string, string> = { ...PRIVATE_HEADERS };
  if (extra.retryAfterSeconds) headers["Retry-After"] = String(extra.retryAfterSeconds);
  return NextResponse.json({ ok: false, error: { code, message, ...extra } }, { status, headers });
}

async function serve(req: NextRequest, rawId: string, count: boolean): Promise<Response> {
  const unavailable = () => failure(503, "unavailable", "Downloads are not available right now.");
  const id = z.uuid().safeParse(rawId);
  const missing = () => failure(404, "not_found", "No such file.");
  if (!id.success) return missing();
  if (!isDbConfigured()) return unavailable();
  try {
    const rate = await takeRateLimit("download-file", clientIp(req.headers), {
      limit: 60,
      windowSeconds: 60,
    });
    if (!rate.allowed) {
      return failure(429, "rate_limited", "Too many downloads. Try again shortly.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      });
    }
    const file = await findPublicFile(id.data);
    if (!file) return missing();
    const url = await presignDownload(file.asset, { filename: file.asset.originalName });
    if (count && !isUncounted(req.headers)) await recordDownload(file);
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
