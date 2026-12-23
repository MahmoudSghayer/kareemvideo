import { createService, listServices } from "@/lib/content/admin/services";
import { revalidateContent } from "@/lib/content/revalidate";
import { serviceCreateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => ({ services: await listServices() }));

export const POST = adminRoute(async (req) => {
  const service = await createService(await parseJson(req, serviceCreateSchema));
  revalidateContent();
  return { service };
});
