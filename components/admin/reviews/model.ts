// What guests said about the cuts, as the dashboard reads and changes it (unit-tested).

export type ReviewStatus = "pending" | "approved" | "hidden";
export type ReviewFilter = ReviewStatus | "all";
export type ReviewAction = "approve" | "hide" | "delete";

export interface ReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  authorName: string | null;
  status: ReviewStatus;
  lang: string | null;
  createdAt: string;
  cut: { id: string; title: string; slug: string };
}

export interface ReviewList {
  items: ReviewItem[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<ReviewStatus, number>;
}

export const FILTERS: { id: ReviewFilter; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "approved", label: "Approved" },
  { id: "hidden", label: "Hidden" },
  { id: "all", label: "All" },
];

export const toFilter = (value: string | null | undefined): ReviewFilter => FILTERS.find((f) => f.id === value)?.id ?? "pending";

export const filterCount = (counts: ReviewList["counts"], filter: ReviewFilter): number =>
  filter === "all" ? counts.pending + counts.approved + counts.hidden : counts[filter];

/** How many pages the list has; an empty one still has its first. */
export const pageCount = (list: Pick<ReviewList, "total" | "pageSize">): number => Math.max(1, Math.ceil(list.total / list.pageSize));

/** `page`, or the last page there is once rows have left the list. */
export const pageToShow = (page: number, list: Pick<ReviewList, "total" | "pageSize">): number => Math.min(page, pageCount(list));

export function reviewsPath(filter: ReviewFilter, page: number, cut?: string | null): string {
  const query = new URLSearchParams({ status: filter, page: String(page) });
  if (cut) query.set("cut", cut);
  return `/api/admin/reviews?${query}`;
}

const AFTER = { approve: "approved", hide: "hidden" } as const;

/** The list as it will be once the server has done `action` on `ids`: shown before it answers. */
export function applyAction(list: ReviewList, filter: ReviewFilter, ids: readonly string[], action: ReviewAction): ReviewList {
  const chosen = new Set(ids);
  const counts = { ...list.counts };
  let total = list.total;
  const items: ReviewItem[] = [];
  for (const item of list.items) {
    if (!chosen.has(item.id)) {
      items.push(item);
      continue;
    }
    counts[item.status] -= 1;
    if (action !== "delete") counts[AFTER[action]] += 1;
    if (action !== "delete" && (filter === "all" || filter === AFTER[action])) items.push({ ...item, status: AFTER[action] });
    else total -= 1;
  }
  return { ...list, items, total, counts };
}
