import type { Metadata } from "next";
import { ServicesScreen } from "@/components/admin/content/ServicesScreen";
import { requireAdmin } from "@/lib/auth/guards";
import { listServices } from "@/lib/content/admin/services";

export const metadata: Metadata = { title: "Services" };
export const dynamic = "force-dynamic";

export default async function ServicesPage() {
  await requireAdmin();
  return <ServicesScreen services={await listServices()} />;
}
