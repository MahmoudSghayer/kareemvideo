import type { Metadata } from "next";
import { CutEditor } from "@/components/admin/content/CutEditor";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";

export const metadata: Metadata = { title: "New cut" };
export const dynamic = "force-dynamic";

export default async function NewCutPage() {
  await requireAdmin();
  const categories = await listCategories("portfolio");
  return <CutEditor item={null} categories={categories} position={null} total={0} />;
}
