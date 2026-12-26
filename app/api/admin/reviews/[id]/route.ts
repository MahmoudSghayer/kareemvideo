import { deleteReview, setReviewStatus } from "@/lib/content/admin/reviews";
import { revalidateContent } from "@/lib/content/revalidate";
import { reviewPatchSchema } from "@/lib/content/schemas";
import { adminRoute, parseJson } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = adminRoute<{ id: string }>(async (req, { params }) => {
  const { status } = await parseJson(req, reviewPatchSchema);
  const review = await setReviewStatus(params.id, status);
  revalidateContent();
  return review;
});

export const DELETE = adminRoute<{ id: string }>(async (_req, { params }) => {
  await deleteReview(params.id);
  revalidateContent();
  return {};
});
