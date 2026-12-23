import { describe, expect, it } from "vitest";
import { changesFrom, draftFrom, missingToPublish } from "@/components/admin/content/draft";
import { applyOrder, bulkSummary, filterCuts, mediaTypeOfFile, timecode, titleFromFilename } from "@/components/admin/content/model";
import type { PortfolioItemDTO } from "@/lib/content/types";

const cut = (over: Partial<PortfolioItemDTO>): PortfolioItemDTO => ({
  id: "a",
  slug: "a",
  title: "A",
  description: null,
  mediaType: "video",
  media: null,
  cover: null,
  hasPreview: false,
  externalUrl: null,
  metaLine: null,
  badge: null,
  tags: [],
  palette: "steel",
  categoryId: null,
  isFeatured: false,
  status: "draft",
  publicState: "draft",
  sortOrder: 0,
  publishedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("cut filters", () => {
  const items = [
    cut({ id: "live", publicState: "live", status: "published", hasPreview: true, tags: ["Ad"] }),
    cut({ id: "hidden", publicState: "hidden_category", status: "published", categoryId: "c1" }),
    cut({ id: "draft", metaLine: "Kuwait" }),
  ];
  const all = { q: "", status: "all" as const, category: "all", missingCover: false };
  const ids = (change: object) => filterCuts(items, { ...all, ...change }).map((i) => i.id);

  it("splits published, drafts and hidden without overlap", () => {
    expect(ids({ status: "published" })).toEqual(["live"]);
    expect(ids({ status: "hidden" })).toEqual(["hidden"]);
    expect(ids({ status: "draft" })).toEqual(["draft"]);
  });
  it("searches title, meta line and tags", () => {
    expect(ids({ q: "kuw" })).toEqual(["draft"]);
    expect(ids({ q: "ad" })).toEqual(["live"]);
  });
  it("filters by category and missing preview", () => {
    expect(ids({ category: "none" })).toEqual(["live", "draft"]);
    expect(ids({ category: "c1" })).toEqual(["hidden"]);
    expect(ids({ missingCover: true })).toEqual(["hidden", "draft"]);
  });
});

describe("files and order", () => {
  it("titles a cut from its file name", () => {
    expect(titleFromFilename("gwm_tank-700.mp4")).toBe("Gwm Tank 700");
    expect(titleFromFilename("BMW-m4 iPhone.mov")).toBe("BMW M4 iPhone");
    expect(titleFromFilename("___.mp4")).toBe("Untitled cut");
  });
  it("recognises what can become a cut", () => {
    expect(mediaTypeOfFile({ name: "a.WEBM", type: "" })).toBe("video");
    expect(mediaTypeOfFile({ name: "a.jpg", type: "image/jpeg" })).toBe("image");
    expect(mediaTypeOfFile({ name: "a.zip", type: "application/zip" })).toBeNull();
  });
  it("reorders a subset in place", () => {
    const list = ["a", "b", "c", "d"].map((id) => ({ id }));
    expect(applyOrder(list, ["d", "b"]).map((i) => i.id)).toEqual(["a", "d", "c", "b"]);
  });
  it("reports a bulk outcome with the reason for skips", () => {
    const result = { updated: 2, skipped: [{ id: "a", reason: "not_publishable" }] };
    expect(bulkSummary("publish", result, [cut({})])).toBe("2 published · 1 skipped — it has no video yet");
  });
  it("counts timecodes in frames", () => {
    expect(timecode(61.5)).toBe("01:01:15");
  });
});

describe("editor draft", () => {
  const item = cut({ mediaType: "link", externalUrl: "https://example.com/a", title: "Old" });
  it("sends only what changed", () => {
    expect(changesFrom(draftFrom(item), item)).toEqual({});
    expect(changesFrom({ ...draftFrom(item), title: "New " }, item)).toEqual({ title: "New" });
  });
  it("names the replacing file on a type change", () => {
    expect(changesFrom({ ...draftFrom(item), mediaType: "video" }, item)).toEqual({ mediaType: "video", mediaAssetId: null });
  });
  it("lists what publishing still needs", () => {
    expect(missingToPublish(draftFrom(null))).toEqual(["Give the cut a title.", "A video cut needs its video."]);
    expect(missingToPublish(draftFrom(item))).toEqual([]);
  });
});
