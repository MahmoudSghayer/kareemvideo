import type { Metadata } from "next";
import { ClientsScreen } from "@/components/admin/content/ClientsScreen";
import { requireAdmin } from "@/lib/auth/guards";
import { listClients } from "@/lib/content/admin/clients";

export const metadata: Metadata = { title: "Clients" };
export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  await requireAdmin();
  return <ClientsScreen clients={await listClients()} />;
}
