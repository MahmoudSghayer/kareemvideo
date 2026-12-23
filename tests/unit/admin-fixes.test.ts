import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch, changesPublicContent, createWarmer, warmPublicPages } from "@/lib/admin/api";
import { hasAlpha, isAnimatedImage } from "@/lib/admin/image-alpha";
import { applyOrder } from "@/lib/admin/reorder";
import { isTabbable } from "@/lib/admin/tabbable";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? Array.from(p, (c) => c.charCodeAt(0)) : p)));
const chunk = (type: string, length = 0) => bytes([0, 0, 0, length], type, new Array(length + 4).fill(0));
const png = (...types: string[]) => bytes([137, 80, 78, 71, 13, 10, 26, 10], ...types.map((t) => Array.from(chunk(t, 2))));
const webp = (first: string, flags: number) => bytes("RIFF", [0, 0, 0, 0], "WEBP", first, [10, 0, 0, 0], [flags, 0, 0, 0]);

describe("alpha and animation", () => {
  it("finds a see-through pixel", () => {
    expect(hasAlpha(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 255]))).toBe(false);
    expect(hasAlpha(new Uint8Array([0, 0, 0, 255, 0, 0, 0, 254]))).toBe(true);
  });

  it("recognises APNG and animated WebP only", () => {
    expect(isAnimatedImage(png("IHDR", "acTL", "IDAT"), "image/png")).toBe(true);
    expect(isAnimatedImage(png("IHDR", "IDAT", "acTL"), "image/png")).toBe(false);
    expect(isAnimatedImage(webp("VP8X", 0x02), "image/webp")).toBe(true);
    expect(isAnimatedImage(webp("VP8X", 0x10), "image/webp")).toBe(false);
    expect(isAnimatedImage(webp("VP8L", 0x02), "image/webp")).toBe(false);
  });
});

describe("applyOrder", () => {
  const base = ["a", "b", "c"];
  const wanted = ["c", "a", "b"];

  it("holds the new order while the parent has not moved anything", () => {
    expect(applyOrder(base, base, wanted)).toEqual(wanted);
    expect(applyOrder(["a", "b", "c", "d"], base, wanted)).toEqual(["c", "a", "b", "d"]);
    expect(applyOrder(["a", "c"], base, wanted)).toEqual(["c", "a"]);
  });

  it("gives way once the parent orders the items itself", () => {
    expect(applyOrder(wanted, base, wanted)).toBeNull();
    expect(applyOrder(["b", "a", "c"], base, wanted)).toBeNull();
  });
});

it("leaves tabindex=-1 and hidden elements out of the Tab order", () => {
  expect(isTabbable({ tabIndex: 0, offsetParent: {} })).toBe(true);
  expect(isTabbable({ tabIndex: -1, offsetParent: {} })).toBe(false);
  expect(isTabbable({ tabIndex: 0, offsetParent: null })).toBe(false);
});

describe("warming public pages", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("only follows successful kinds of change", () => {
    expect(changesPublicContent("POST", "/api/admin/videos")).toBe(true);
    expect(changesPublicContent("DELETE", "/api/admin/assets/1")).toBe(true);
    expect(changesPublicContent("GET", "/api/admin/videos")).toBe(false);
    expect(changesPublicContent("POST", "/api/admin/auth/logout")).toBe(false);
    expect(changesPublicContent("POST", "/api/admin/uploads")).toBe(false);
    expect(changesPublicContent("POST", "/api/admin/uploads/1/complete")).toBe(false);
    expect(changesPublicContent("POST", "/api/contact")).toBe(false);
  });

  it("debounces, merges paths and ignores failures", async () => {
    vi.useFakeTimers();
    const request = vi.fn((path: string) => {
      if (path === "/") throw new Error("down");
      return Promise.reject(new Error("down"));
    });
    const warm = createWarmer(request);
    warm(["/downloads/a"]);
    vi.advanceTimersByTime(1000);
    warm(["/downloads/b", "/"]);
    vi.advanceTimersByTime(1499);
    expect(request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(request.mock.calls.map(([p]) => p)).toEqual(["/", "/downloads", "/downloads/a", "/downloads/b"]);
  });

  it("does nothing without a window", () => {
    vi.useFakeTimers();
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    warmPublicPages(["/x"]);
    vi.runAllTimers();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports an abort during the body as an abort", async () => {
    const controller = new AbortController();
    vi.stubGlobal("fetch", async () => ({
      status: 200,
      json: async () => {
        controller.abort();
        throw new DOMException("aborted", "AbortError");
      },
    }));
    await expect(apiFetch("/api/admin/x", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});
