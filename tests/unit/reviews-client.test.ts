import { afterEach, describe, expect, it, vi } from "vitest";
import { translate, type I18nKey, type Lang } from "@/lib/i18n";
import { countText, loadReviews, readOwnReview, relativeDate, rememberOwnReview, sendReview } from "@/lib/reviews";

const own = { rating: 4, comment: "  Lovely grade.\nSecond line  ", authorName: " " };
const answer = (status: number, body: unknown) =>
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
afterEach(() => vi.unstubAllGlobals());

describe("reviews", () => {
  it("sends the contract's body, trimmed, with empty extras left out", async () => {
    answer(200, { ok: true, data: { status: "pending" } });
    expect(await sendReview("a b", own, "ar", "")).toEqual({ status: "pending" });
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(url).toBe("/api/cuts/a%20b/reviews");
    expect(JSON.parse(init!.body as string)).toEqual({ rating: 4, comment: "Lovely grade.\nSecond line", lang: "ar", website: "" });
  });

  it("sends one browser id with every review, and none when storage is refused", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    answer(200, { ok: true, data: { status: "approved" } });
    await sendReview("x", own, "en", "");
    await sendReview("y", own, "en", "");
    const ids = vi.mocked(fetch).mock.calls.map(([, init]) => JSON.parse(init!.body as string).visitorId);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-/);
    expect(ids[1]).toBe(ids[0]);
    vi.stubGlobal("localStorage", undefined);
    answer(200, { ok: true, data: { status: "approved" } });
    await sendReview("x", own, "en", "");
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0]![1]!.body as string)).not.toHaveProperty("visitorId");
  });

  it("names the field at fault, for the page to word itself", async () => {
    answer(400, { ok: false, error: "Please fill in all fields correctly.", field: "comment" });
    expect(await sendReview("x", own, "ar", "")).toEqual({ field: "comment" });
  });

  it("uses the server's words only for a status it has none for", async () => {
    answer(409, { ok: false, error: "Already closed." });
    expect(await sendReview("x", own, "en", "")).toEqual({ error: { text: "Already closed." } });
  });

  it.each([
    [400, "rev_err_check"],
    [403, "rev_err_off"],
    [429, "rev_err_rate"],
    [500, "rev_err_send"],
  ])("answers a %i refusal with %s", async (status, key) => {
    answer(status, { ok: false, error: "no" });
    expect(await sendReview("x", own, "en", "")).toEqual({ error: key });
  });

  it("fails a load that is not ok", async () => {
    answer(500, { ok: false });
    await expect(loadReviews("x")).rejects.toThrow();
  });

  it("remembers the visitor's review per cut, and ignores what is not one", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    rememberOwnReview("x", own);
    expect(readOwnReview("x")).toEqual(own);
    expect(readOwnReview("y")).toBeNull();
    store.set("ka_review:y", '{"rating":9}');
    store.set("ka_review:z", "not json");
    expect(readOwnReview("y")).toBeNull();
    expect(readOwnReview("z")).toBeNull();
  });

  it("uses each language's plural forms", () => {
    const t = (lang: Lang) => (key: I18nKey) => translate(lang, key);
    expect([1, 3].map((n) => countText(t("en"), "en", "rev_count", n))).toEqual(["1 rating", "3 ratings"]);
    expect([1, 2, 3, 11].map((n) => countText(t("ar"), "ar", "rev_count", n))).toEqual(["تقييم واحد", "تقييمان", "3 تقييمات", "11 تقييمًا"]);
  });

  it("dates a comment from now", () => {
    const now = Date.parse("2026-03-10T12:00:00Z");
    expect(relativeDate("2026-03-08T12:00:00Z", "en", now)).toBe("2 days ago");
    expect(relativeDate("2026-03-10T11:59:59.800Z", "en", now)).toBe("now");
    expect(relativeDate("nonsense", "en", now)).toBe("");
  });
});
