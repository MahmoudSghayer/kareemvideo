import { deleteClient, updateClient } from "@/lib/content/admin/clients";
import { parseId } from "@/lib/content/admin/common";
import { revalidateContent } from "@/lib/content/revalidate";
import { clientUpdateSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const id = parseId(params.id, "client");
  const client = await updateClient(id, await parseJson(req, clientUpdateSchema));
  revalidateContent();
  return { client };
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  await deleteClient(parseId(params.id, "client"));
  revalidateContent();
  return {};
});
