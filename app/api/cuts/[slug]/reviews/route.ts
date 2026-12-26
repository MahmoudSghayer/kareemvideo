import { NextResponse } from "next/server";
import { publicCutId, publicCutReviews, saveReview } from "@/lib/content/cut-reviews";
import { takeRateLimit } from "@/lib/content/rate-limit";
import { revalidateContent } from "@/lib/content/revalidate";
import { reviewSubmitSchema } from "@/lib/content/schemas";
import { getSiteSettings } from "@/lib/content/settings";
import { isDbConfigured } from "@/lib/env";
import { readLimitedText } from "@/lib/http/body";
import { describeError } from "@/lib/http/describe-error";
import { clientIp, isSameOrigin } from "@/lib/http/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 64 * 1024;

type Context = { params: Promise<{ slug: string }> };

const answer = (body: object, status = 200, headers: Record<string, string> = {}) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const refuse = (status: number, error: string, extra: { field?: string } = {}, headers?: Record<string, string>) =>
  answer({ ok: false, error, ...extra }, status, headers);
const notFound = () => refuse(404, "No such cut.");

async function guarded(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    console.error("[reviews]", describeError(error));
    return refuse(500, "Something went wrong. Please try again later.");
  }
}

export function GET(_req: Request, { params }: Context) {
  return guarded(async () => {
    const off = { ok: true, data: { enabled: false, average: null, count: 0, reviews: [] } };
    if (!isDbConfigured()) return answer(off);
    const id = await publicCutId((await params).slug);
    if (!id) return notFound();
    if (!(await getSiteSettings()).reviews.enabled) return answer(off);
    return answer({ ok: true, data: await publicCutReviews(id) });
  });
}

export function POST(req: Request, { params }: Context) {
  return guarded(async () => {
    if (!isSameOrigin(req.headers, req.headers.get("host"))) {
      return refuse(403, "Please send the form from kareem.video.");
    }
    const raw = await readLimitedText(req, MAX_BODY_BYTES);
    if (raw === null) return refuse(413, "That review is too long.");
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error();
      body = parsed as Record<string, unknown>;
    } catch {
      return refuse(400, "Bad request");
    }
    // Bot filled the honeypot: pretend it is waiting for approval, store nothing.
    if (body.website) return answer({ ok: true, data: { status: "pending" } });

    const input = reviewSubmitSchema.safeParse(body);
    if (!input.success) {
      return refuse(400, "Please fill in all fields correctly.", { field: String(input.error.issues[0]?.path[0] ?? "") });
    }
    const off = () => refuse(403, "Reviews are turned off.");
    if (!isDbConfigured()) return off();
    const { reviews } = await getSiteSettings();
    if (!reviews.enabled) return off();
    const id = await publicCutId((await params).slug);
    if (!id) return notFound();

    const ip = clientIp(req.headers);
    const rate = await takeRateLimit("review", ip, {
      limit: 5,
      windowSeconds: 60 * 60,
      globalLimit: 100,
    });
    if (!rate.allowed) {
      return refuse(429, "Too many reviews just now. Please try again later.", {}, {
        "Retry-After": String(rate.retryAfterSeconds),
      });
    }
    const saved = await saveReview(id, ip, input.data, reviews.autoApprove);
    if (saved.changesPublic) revalidateContent();
    return answer({ ok: true, data: { status: saved.status } });
  });
}
