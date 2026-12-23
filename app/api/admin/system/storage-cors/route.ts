import { z } from "zod";
import { adminRoute, HttpError, parseJson } from "@/lib/http/admin-route";
import { SITE_URL } from "@/lib/site";
import { applyBucketCors } from "@/lib/storage/assets";
import { CorsNotPermittedError } from "@/lib/storage/errors";
import { normaliseOrigin } from "@/lib/storage/origins";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({ origins: z.array(z.string().max(200)).min(1).max(10).optional() });

export const POST = adminRoute(async (req) => {
  const { origins } = await parseJson(req, body);
  // Same-origin enforcement has already checked Origin against the request host.
  const own = req.headers.get("origin") ?? req.nextUrl.origin;
  const requested = origins ?? [own];
  const cleaned = requested.map(normaliseOrigin);
  if (cleaned.some((o) => o === null)) {
    throw new HttpError(400, "bad_origin_value", "Origins must look like https://example.com.");
  }
  // A session alone must not be able to open the buckets to another site. The command-line
  // script stays free to set anything.
  const allowed = [new URL(SITE_URL).origin, normaliseOrigin(own)];
  if (cleaned.some((o) => !allowed.includes(o))) {
    throw new HttpError(
      400,
      "origin_not_allowed",
      "Only this site's own addresses can be allowed here. For another origin use the r2-cors script.",
    );
  }
  try {
    await applyBucketCors(cleaned as string[]);
  } catch (error) {
    if (!(error instanceof CorsNotPermittedError)) throw error;
    throw new HttpError(502, "cors_not_permitted", error.message, {
      details: { corsRules: error.corsRules },
    });
  }
  return { origins: cleaned };
});
