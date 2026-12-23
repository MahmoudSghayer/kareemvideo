import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

// Temporary: the Overview screen replaces this.
export default async function AdminHome() {
  await requireAdmin();
  redirect("/admin/security");
}
