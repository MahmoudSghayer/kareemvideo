import { createClient, listClients } from "@/lib/content/admin/clients";
import { revalidateContent } from "@/lib/content/revalidate";
import { clientCreateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => ({ clients: await listClients() }));

export const POST = adminRoute(async (req) => {
  const client = await createClient(await parseJson(req, clientCreateSchema));
  revalidateContent();
  return { client };
});
