import "server-only";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { cutReviews, portfolioItems, type CutReviewRow } from "@/lib/db/schema";
import type { ReviewBulk, ReviewListQuery } from "../schemas";
import type { AdminReviewDTO, AdminReviewPage, BulkResult, ReviewStatus } from "../types";
import { notFound, parseId } from "./common";

const PAGE_SIZE = 25;

const columns = {
  review: cutReviews,
  cut: { id: portfolioItems.id, title: portfolioItems.title, slug: portfolioItems.slug },
};

const toDTO = ({ review, cut }: { review: CutReviewRow; cut: AdminReviewDTO["cut"] }): AdminReviewDTO => ({
  id: review.id,
  rating: review.rating,
  comment: review.comment,
  authorName: review.authorName,
  status: review.status,
  lang: review.lang,
  createdAt: review.createdAt.toISOString(),
  cut,
});

const joined = () =>
  getDb().select(columns).from(cutReviews).innerJoin(portfolioItems, eq(portfolioItems.id, cutReviews.portfolioItemId));

/** `counts` and `total` follow the cut filter; `total` also follows the status filter. */
export async function listReviews({ status, cut, page }: ReviewListQuery): Promise<AdminReviewPage> {
  const ofCut = cut ? eq(cutReviews.portfolioItemId, cut) : undefined;
  const grouped = await getDb()
    .select({ status: cutReviews.status, count: sql<number>`count(*)::int` })
    .from(cutReviews)
    .where(ofCut)
    .groupBy(cutReviews.status);
  const counts: Record<ReviewStatus, number> = { pending: 0, approved: 0, hidden: 0 };
  for (const row of grouped) counts[row.status] = row.count;
  const rows = await joined()
    .where(and(ofCut, status === "all" ? undefined : eq(cutReviews.status, status)))
    .orderBy(desc(cutReviews.createdAt), desc(cutReviews.id))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);
  const total = status === "all" ? counts.pending + counts.approved + counts.hidden : counts[status];
  return { items: rows.map(toDTO), total, page, pageSize: PAGE_SIZE, counts };
}

export async function setReviewStatus(value: string, status: "approved" | "hidden"): Promise<AdminReviewDTO> {
  const id = parseId(value, "review");
  await getDb().update(cutReviews).set({ status }).where(eq(cutReviews.id, id));
  const [row] = await joined().where(eq(cutReviews.id, id));
  if (!row) throw notFound("review");
  return toDTO(row);
}

export async function deleteReview(value: string): Promise<void> {
  const id = parseId(value, "review");
  const [row] = await getDb().delete(cutReviews).where(eq(cutReviews.id, id)).returning({ id: cutReviews.id });
  if (!row) throw notFound("review");
}

export async function bulkReviews({ ids, action }: ReviewBulk): Promise<BulkResult> {
  const where = inArray(cutReviews.id, ids);
  const done =
    action === "delete"
      ? await getDb().delete(cutReviews).where(where).returning({ id: cutReviews.id })
      : await getDb()
          .update(cutReviews)
          .set({ status: action === "approve" ? "approved" : "hidden" })
          .where(where)
          .returning({ id: cutReviews.id });
  const found = new Set(done.map((r) => r.id));
  return {
    updated: done.length,
    skipped: [...new Set(ids)].filter((id) => !found.has(id)).map((id) => ({ id, reason: "not_found" })),
  };
}
