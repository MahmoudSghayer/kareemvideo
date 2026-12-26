import type { Metadata } from "next";
import { MediaLibrary } from "@/components/admin/content/MediaLibrary";
import { requireAdmin } from "@/lib/auth/guards";
import { listCategories } from "@/lib/content/admin/categories";
import { listPortfolio } from "@/lib/content/admin/portfolio";

export const metadata: Metadata = { title: "Images" };
export const dynamic = "force-dynamic";

export default async function ImagesPage(props: { searchParams: Promise<{ upload?: string }> }) {
  const searchParams = await props.searchParams;
  await requireAdmin();
  const [items, categories] = await Promise.all([listPortfolio({}), listCategories("portfolio")]);
  return <MediaLibrary kind="image" items={items} categories={categories} openUpload={searchParams.upload === "1"} />;
}
