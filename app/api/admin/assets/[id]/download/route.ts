import { NextResponse } from "next/server";
import { assetDownloadUrl } from "@/lib/content/admin/assets";
import { parseId } from "@/lib/content/admin/common";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute<{ id: string }>(async (_req, { params }) =>
  NextResponse.redirect(await assetDownloadUrl(parseId(params.id, "file")), 302),
);
