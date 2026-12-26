// Visitor side of cut reviews: what the public routes and the home page read and write.
import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { categories, cutReviews, portfolioItems } from "@/lib/db/schema";
import { addressKey, UNKNOWN_ADDRESS } from "@/lib/http/request";
import { oneDecimal, reviewStatus } from "./reviews";
import type { ReviewSubmit } from "./schemas";
import { SLUG_PATTERN } from "./slug";
import type { PublicCutReviews, PublicPortfolioItem } from "./types";
import { isPubliclyVisible } from "./visibility";

const SHOWN = 50;

/**
 * Keyed like the rate limiter's hash, but without the day, so the next review from the same browser
 * at the same address replaces the last. An unknown address stands for everyone at once, so by
 * itself it never matches anything.
 */
export function visitorHash(ip: string, visitorId?: string): string {
  if (ip === UNKNOWN_ADDRESS && !visitorId) return randomBytes(16).toString("hex");
  const key = createHmac("sha256", process.env.DATABASE_URL ?? "")
    .update("cut-review-visitor")
    .digest();
  return createHmac("sha256", key).update(visitorId ? `${addressKey(ip)}|${visitorId}` : addressKey(ip)).digest("hex").slice(0, 32);
}

/** The id of the cut at this address, if visitors can see it. */
export async function publicCutId(slug: string): Promise<string | null> {
  if (slug.length > 80 || !SLUG_PATTERN.test(slug)) return null;
  const [row] = await getDb()
    .select({ id: portfolioItems.id, status: portfolioItems.status, visible: categories.isVisible })
    .from(portfolioItems)
    .leftJoin(categories, eq(categories.id, portfolioItems.categoryId))
    .where(eq(portfolioItems.slug, slug));
  if (!row) return null;
  return isPubliclyVisible(row.status, row.visible === null ? null : { isVisible: row.visible }) ? row.id : null;
}

/** One grouped query for all the cuts. */
export async function cutRatings(ids: string[]): Promise<Map<string, NonNullable<PublicPortfolioItem["rating"]>>> {
  if (ids.length === 0) return new Map();
  const rows = await getDb()
    .select({
      id: cutReviews.portfolioItemId,
      average: sql<number>`avg(${cutReviews.rating})::float8`,
      count: sql<number>`count(*)::int`,
    })
    .from(cutReviews)
    .where(and(inArray(cutReviews.portfolioItemId, ids), eq(cutReviews.status, "approved")))
    .groupBy(cutReviews.portfolioItemId);
  return new Map(rows.map((r) => [r.id, { average: oneDecimal(r.average), count: r.count }]));
}

export async function publicCutReviews(cutId: string): Promise<PublicCutReviews> {
  const rating = (await cutRatings([cutId])).get(cutId);
  const rows = await getDb()
    .select()
    .from(cutReviews)
    .where(and(eq(cutReviews.portfolioItemId, cutId), eq(cutReviews.status, "approved"), isNotNull(cutReviews.comment)))
    .orderBy(desc(cutReviews.createdAt), desc(cutReviews.id))
    .limit(SHOWN);
  return {
    enabled: true,
    average: rating?.average ?? null,
    count: rating?.count ?? 0,
    reviews: rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment as string,
      authorName: r.authorName,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/** `changesPublic`: what visitors see differs from before. */
export async function saveReview(
  cutId: string,
  ip: string,
  { visitorId, ...input }: ReviewSubmit,
  autoApprove: boolean,
): Promise<{ status: "approved" | "pending"; changesPublic: boolean }> {
  const hash = visitorHash(ip, visitorId);
  return getDb().transaction(async (tx) => {
    const [before] = await tx
      .select({ status: cutReviews.status, comment: cutReviews.comment, authorName: cutReviews.authorName })
      .from(cutReviews)
      .where(and(eq(cutReviews.portfolioItemId, cutId), eq(cutReviews.visitorHash, hash)))
      .for("update");
    // Words the owner has already approved need no second look when only the stars change.
    const sameWords = before?.status === "approved" && before.comment === input.comment && before.authorName === input.authorName;
    const decided = sameWords ? "approved" : (reviewStatus(input, autoApprove) as "approved" | "pending");
    // Only the owner undoes a hide.
    const hidden = before?.status === "hidden";
    const values = { ...input, status: hidden ? ("hidden" as const) : decided };
    await tx
      .insert(cutReviews)
      .values({ ...values, portfolioItemId: cutId, visitorHash: hash })
      .onConflictDoUpdate({
        target: [cutReviews.portfolioItemId, cutReviews.visitorHash],
        set: { ...values, createdAt: sql`now()`, updatedAt: sql`now()` },
      });
    // A hidden review is answered like a waiting one, so nothing reveals the hide.
    const status = hidden ? "pending" : decided;
    return { status, changesPublic: !hidden && (status === "approved" || before?.status === "approved") };
  });
}
