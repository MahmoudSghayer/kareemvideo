import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/content/defaults";
import { oneDecimal, reviewStatus } from "@/lib/content/reviews";
import { reviewBulkSchema, reviewListQuerySchema, reviewPatchSchema, reviewSubmitSchema } from "@/lib/content/schemas";
import { repairSetting } from "@/lib/content/settings-repair";

describe("review submissions", () => {
  it("trims, empties to null and defaults the language", () => {
    expect(reviewSubmitSchema.parse({ rating: 5, comment: "  ", authorName: " Mo " })).toEqual({
      rating: 5,
      comment: null,
      authorName: "Mo",
      lang: "en",
    });
  });

  it.each([
    { rating: 0 },
    { rating: 6 },
    { rating: 4.5 },
    { rating: "5" },
    { rating: 5, comment: "x".repeat(1001) },
    { rating: 5, authorName: "x".repeat(61) },
    { rating: 5, comment: "a\u0000b" },
    { rating: 5, lang: "fr" },
  ])("refuses %j", (body) => {
    expect(reviewSubmitSchema.safeParse(body).success).toBe(false);
  });

  it("holds any words for approval unless approval is automatic", () => {
    expect(reviewStatus({ comment: null, authorName: null }, false)).toBe("approved");
    expect(reviewStatus({ comment: "Nice", authorName: null }, false)).toBe("pending");
    expect(reviewStatus({ comment: null, authorName: "Mo" }, false)).toBe("pending");
    expect(reviewStatus({ comment: "Nice", authorName: "Mo" }, true)).toBe("approved");
  });

  it("rounds to one decimal", () => {
    expect([oneDecimal(4.25), oneDecimal(14 / 3), oneDecimal(5)]).toEqual([4.3, 4.7, 5]);
  });
});

describe("review moderation input and setting", () => {
  it("validates the list query, patch and bulk bodies", () => {
    expect(reviewListQuerySchema.parse({})).toEqual({ status: "all", page: 1 });
    expect(reviewListQuerySchema.safeParse({ page: "0" }).success).toBe(false);
    expect(reviewPatchSchema.safeParse({ status: "pending" }).success).toBe(false);
    const id = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
    expect(reviewBulkSchema.safeParse({ ids: Array(101).fill(id), action: "hide" }).success).toBe(false);
    expect(reviewBulkSchema.safeParse({ ids: [], action: "hide" }).success).toBe(false);
  });

  it("defaults and repairs the reviews setting", () => {
    expect(DEFAULT_SETTINGS.reviews).toEqual({ enabled: true, autoApprove: false });
    expect(repairSetting("reviews", { enabled: false })).toEqual({ enabled: false, autoApprove: false });
    expect(repairSetting("reviews", { enabled: "no", autoApprove: true })).toEqual({ enabled: true, autoApprove: true });
  });
});
