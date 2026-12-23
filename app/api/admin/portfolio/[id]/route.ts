import { deletePortfolioItem, getPortfolioItem, updatePortfolioItem } from "@/lib/content/admin/portfolio";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { portfolioUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute<{ id: string }>(async (_req, { params }) => ({
  item: await getPortfolioItem(parseId(params.id)),
}));

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id);
  const item = await updatePortfolioItem(id, await parseJson(req, portfolioUpdateSchema));
  revalidateContent();
  return { item };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  await deletePortfolioItem(parseId(params.id));
  revalidateContent();
  return {};
});
