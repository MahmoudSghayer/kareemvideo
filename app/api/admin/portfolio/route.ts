import { createPortfolioItem, listPortfolio } from "@/lib/content/admin/portfolio";
import { parseQuery } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { portfolioCreateSchema, portfolioQuerySchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async (req) => ({
  items: await listPortfolio(parseQuery(req, portfolioQuerySchema)),
}));

export const POST = adminRoute(async (req) => {
  const item = await createPortfolioItem(await parseJson(req, portfolioCreateSchema));
  revalidateContent();
  return { item };
});
