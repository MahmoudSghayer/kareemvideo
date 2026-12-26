import { describe, expect, it } from "vitest";
import { applyAction, filterCount, pageCount, pageToShow, reviewsPath, toFilter, type ReviewItem, type ReviewList } from "@/components/admin/reviews/model";

const item = (id: string, status: ReviewItem["status"]) => ({ id, status }) as ReviewItem;
const list: ReviewList = { items: [item("a", "pending"), item("b", "pending")], total: 30, page: 1, pageSize: 25, counts: { pending: 30, approved: 2, hidden: 1 } };

describe("the reviews page", () => {
  it("takes a row off a tab it no longer belongs to, and moves the counts", () => {
    const next = applyAction(list, "pending", ["a"], "approve");
    expect(next.items.map((i) => i.id)).toEqual(["b"]);
    expect(next.total).toBe(29);
    expect(next.counts).toEqual({ pending: 29, approved: 3, hidden: 1 });
    expect(list.counts.pending).toBe(30); // the list it started from is kept for a rollback
  });

  it("keeps the row under All, with its new status", () => {
    const next = applyAction(list, "all", ["a", "b"], "hide");
    expect(next.items.map((i) => i.status)).toEqual(["hidden", "hidden"]);
    expect(next.total).toBe(30);
    expect(next.counts).toEqual({ pending: 28, approved: 2, hidden: 3 });
  });

  it("drops a deleted one from the counts", () => {
    const next = applyAction(list, "all", ["b"], "delete");
    expect(next.items).toHaveLength(1);
    expect(filterCount(next.counts, "all")).toBe(32);
  });

  it("opens Pending for an unknown tab, and names the cut only when there is one", () => {
    expect(toFilter("nonsense")).toBe("pending");
    expect(toFilter("hidden")).toBe("hidden");
    expect(reviewsPath("all", 2)).toBe("/api/admin/reviews?status=all&page=2");
    expect(reviewsPath("pending", 1, "c1")).toBe("/api/admin/reviews?status=pending&page=1&cut=c1");
  });

  it("counts the pages, and an empty list still has one", () => {
    const pages = (total: number) => pageCount({ total, pageSize: 25 });
    expect([0, 1, 25, 26, 50, 51].map(pages)).toEqual([1, 1, 1, 2, 2, 3]);
  });

  it("steps back to the last page left once the current one is emptied", () => {
    const second = { ...list, items: list.items, total: 27, page: 2 };
    const emptied = applyAction(second, "pending", ["a", "b"], "delete");
    expect(pageToShow(2, emptied)).toBe(1);
    expect(pageToShow(3, { total: 50, pageSize: 25 })).toBe(2);
    expect(pageToShow(2, { total: 0, pageSize: 25 })).toBe(1);
  });

  it("stays on a page that still exists", () => {
    expect(pageToShow(1, { total: 5, pageSize: 25 })).toBe(1);
    expect(pageToShow(2, { total: 26, pageSize: 25 })).toBe(2);
  });
});
