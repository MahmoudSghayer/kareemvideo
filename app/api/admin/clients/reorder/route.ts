import { reorderClients } from "@/lib/content/admin/clients";
import { revalidateContent } from "@/lib/content/revalidate";
import { reorderSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req) => {
  await reorderClients((await parseJson(req, reorderSchema)).ids);
  revalidateContent();
  return {};
});
