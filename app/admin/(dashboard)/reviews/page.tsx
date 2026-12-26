import type { Metadata } from "next";
import { toFilter } from "@/components/admin/reviews/model";
import { ReviewsScreen } from "@/components/admin/reviews/ReviewsScreen";
import { requireAdmin } from "@/lib/auth/guards";

export const metadata: Metadata = { title: "Reviews" };
export const dynamic = "force-dynamic";

export default async function ReviewsPage({ searchParams }: { searchParams: Promise<{ status?: string; cut?: string }> }) {
  await requireAdmin();
  const { status, cut } = await searchParams;
  return <ReviewsScreen key={cut ?? ""} initialFilter={toFilter(status)} cut={cut || null} />;
}
