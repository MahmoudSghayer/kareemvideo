import { describe, expect, it } from "vitest";
import { niceAxis, smoothPath } from "@/components/admin/charts/scale";
import { MAX_SCREENSHOTS, matchesStatus, nextVersion, toForm, toPatch, urlError, versionLabel } from "@/components/admin/downloads/model";
import { storageSlices } from "@/components/admin/overview/model";
import { MAX_SCREENSHOTS as SERVER_MAX, isHttpUrl } from "@/lib/content/schemas";
import type { DownloadDTO } from "@/lib/content/types";

describe("download version names", () => {
  it("raises the last number and skips taken ones", () => {
    expect(nextVersion(undefined)).toBe("1.0");
    expect(nextVersion("1.2")).toBe("1.3");
    expect(nextVersion("1.9")).toBe("1.10");
    expect(nextVersion("2.09")).toBe("2.10");
    expect(nextVersion("v2")).toBe("v3");
    expect(nextVersion("1.0", ["1.0", "1.1"])).toBe("1.2");
    expect(nextVersion("beta")).toBe("beta.1");
    expect(versionLabel("1.0")).toBe("v1.0");
    expect(versionLabel("v2")).toBe("v2");
  });
});

describe("download form", () => {
  const item = {
    title: "A",
    slug: "a",
    summary: null,
    description: null,
    fileTypeLabel: null,
    tags: [],
    categoryId: "c1",
    cover: null,
    isFeatured: false,
    docsUrl: null,
    githubUrl: null,
  } as unknown as DownloadDTO;

  it("sends only what changed, under the API's names", () => {
    const saved = toForm(item);
    expect(toPatch(saved, saved)).toEqual({});
    expect(toPatch(saved, { ...saved, categoryId: "", coverId: "x", title: "B" })).toEqual({
      categoryId: null,
      coverAssetId: "x",
      title: "B",
    });
  });

  it("accepts only web addresses", () => {
    expect(urlError("")).toBeUndefined();
    expect(urlError("https://example.com/docs")).toBeUndefined();
    expect(urlError("javascript:alert(1)")).toBeDefined();
    expect(urlError("example.com")).toBeDefined();
  });

  it("agrees with the server's rules", () => {
    expect(MAX_SCREENSHOTS).toBe(SERVER_MAX);
    for (const url of ["https://a.co/x", "http://a.co", "https://u:p@a.co", "https://a.co/a b", "https:\\\\a.co", "https://@a.co", "ftp://a.co", "https://"]) {
      expect(urlError(url) === undefined, url).toBe(isHttpUrl(url));
    }
  });

  it("keeps Live to what visitors get: no files and hidden each have their own filter", () => {
    const state = (publicState: DownloadDTO["publicState"]) => ({ publicState }) as DownloadDTO;
    expect(matchesStatus(state("live"), "published")).toBe(true);
    expect(matchesStatus(state("no_files"), "published")).toBe(false);
    expect(matchesStatus(state("no_files"), "no_files")).toBe(true);
    expect(matchesStatus(state("hidden_category"), "published")).toBe(false);
    expect(matchesStatus(state("hidden_category"), "hidden")).toBe(true);
  });
});

describe("charts", () => {
  it("builds an integer axis that reaches the peak", () => {
    for (const max of [0, 1, 3, 5, 7, 84, 1204]) {
      const { top, ticks } = niceAxis(max);
      expect(top).toBeGreaterThanOrEqual(max);
      expect(ticks).toHaveLength(5);
      expect(ticks.every(Number.isInteger)).toBe(true);
    }
    expect(smoothPath([])).toBe("");
  });

  it("keeps every stored byte in one storage slice", () => {
    const byKind = (["image", "video", "document", "archive", "code", "other"] as const).map((kind) => ({ kind, count: 1, bytes: 10 }));
    expect(storageSlices(byKind).reduce((sum, s) => sum + s.value, 0)).toBe(60);
  });
});
