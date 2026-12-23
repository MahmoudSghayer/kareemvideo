import { describe, expect, it } from "vitest";
import { countKey, countText, formatDate } from "@/components/downloads/format";
import { translate, type Lang } from "@/lib/i18n";

const count = (n: number, lang: Lang) => countText(n, lang, (key) => translate(lang, key));

describe("download counts", () => {
  it.each([
    [0, "dl_count", "0 تحميل"],
    [1, "dl_count_one", "تحميل واحد"],
    [2, "dl_count_two", "تحميلان"],
    [3, "dl_count_few", "3 تحميلات"],
    [10, "dl_count_few", "10 تحميلات"],
    [11, "dl_count_many", "11 تحميلًا"],
    [99, "dl_count_many", "99 تحميلًا"],
    [100, "dl_count", "100 تحميل"],
    [101, "dl_count", "101 تحميل"],
    [102, "dl_count", "102 تحميل"],
  ])("%i in Arabic", (n, key, text) => {
    expect(countKey(n, "ar")).toBe(key);
    expect(count(n, "ar")).toBe(text);
  });

  it("keeps the singular noun after a compact thousand", () => {
    expect(countKey(1000, "ar")).toBe("dl_count");
    expect(countKey(1005, "ar")).toBe("dl_count");
    expect(count(1000, "ar")).toMatch(/^1\sألف تحميل$/);
  });

  it.each([
    [0, "0 downloads"],
    [1, "1 download"],
    [2, "2 downloads"],
    [3, "3 downloads"],
    [11, "11 downloads"],
    [101, "101 downloads"],
    [1000, "1K downloads"],
  ])("%i in English", (n, text) => {
    expect(count(n, "en")).toBe(text);
  });
});

describe("release dates", () => {
  const iso = "2026-12-05T23:30:00.000Z";
  it("writes Arabic month names with Western digits, in UTC", () => {
    const text = formatDate(iso, "ar");
    expect(text).toContain("ديسمبر");
    expect(text).toMatch(/\b5\b.*\b2026\b/);
    expect(text).not.toMatch(/[\u0660-\u0669]/);
  });
  it("writes day, short month and year in English", () => {
    expect(formatDate(iso, "en")).toBe("5 Dec 2026");
  });
});
