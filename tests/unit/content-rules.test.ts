import path from "node:path";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_CLIENTS,
  DEFAULT_SETTINGS,
  STATIC_LOGO_SIZES,
} from "@/lib/content/defaults";
import { isUncounted } from "@/lib/content/file-download";
import { applySubsetOrder } from "@/lib/content/order";
import { rateLimitSubject } from "@/lib/content/rate-limit";
import { repairSetting } from "@/lib/content/settings-repair";
import { slugify, SLUG_PATTERN, uniqueSlug } from "@/lib/content/slug";
import { getTextCatalog, isOverridableKey } from "@/lib/content/text-catalog";
import {
  downloadPublicState,
  isPubliclyVisible,
  publicState,
} from "@/lib/content/visibility";
import { en } from "@/lib/i18n";

describe("slugs", () => {
  it.each([
    ["BMW M4", "bmw-m4"],
    ["WANS Café", "wans-cafe"],
    ["  Food & Beverage!  ", "food-and-beverage"],
    ["Kareem's LUTs — v2.0", "kareems-luts-v2-0"],
    ["مونتاج", ""],
    ["!!!", ""],
  ])("slugify(%j) = %j", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it("stays within 80 characters and well formed", () => {
    const long = slugify(`${"a".repeat(79)} bcd`);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long).toMatch(SLUG_PATTERN);
  });

  it("suffixes until free, without exceeding the limit", () => {
    expect(uniqueSlug("a", new Set())).toBe("a");
    expect(uniqueSlug("a", new Set(["a", "a-2"]))).toBe("a-3");
    const long = "a".repeat(80);
    const next = uniqueSlug(long, new Set([long]));
    expect(next).toHaveLength(80);
    expect(next.endsWith("-2")).toBe(true);
  });
});

describe("visibility rule", () => {
  it.each([
    ["published", null, true],
    ["published", { isVisible: true }, true],
    ["published", { isVisible: false }, false],
    ["draft", null, false],
    ["draft", { isVisible: true }, false],
  ] as const)("%s in %j → %s", (status, category, expected) => {
    expect(isPubliclyVisible(status, category)).toBe(expected);
  });
});

describe("public state", () => {
  it.each([
    ["draft", { isVisible: false }, false, "draft", "draft"],
    ["published", { isVisible: false }, false, "hidden_category", "hidden_category"],
    ["published", null, false, "live", "no_files"],
    ["published", { isVisible: true }, true, "live", "live"],
  ] as const)("%s in %j, files %s", (status, category, files, item, download) => {
    expect(publicState(status, category)).toBe(item);
    expect(downloadPublicState(status, category, files)).toBe(download);
  });
});

describe("subset reorder", () => {
  it("keeps unlisted items where they were", () => {
    const all = ["a", "b", "c", "d", "e"];
    expect(applySubsetOrder(all, ["e", "d", "c", "b", "a"])).toEqual(["e", "d", "c", "b", "a"]);
    expect(applySubsetOrder(all, ["d", "b"])).toEqual(["a", "d", "c", "b", "e"]);
    expect(applySubsetOrder(all, [])).toEqual(all);
    expect(applySubsetOrder(all, ["a", "a"])).toBeNull();
    expect(applySubsetOrder(all, ["z"])).toBeNull();
  });
});

describe("text catalogue", () => {
  const keys = getTextCatalog().flatMap((g) => g.keys.map((k) => k.key));

  it("lists every dictionary key except the structured and fixed ones, once", () => {
    const expected = Object.keys(en).filter((k) => !/^(svc\d+_|craft_|exp\d+_|nf_)/.test(k));
    expect([...keys].sort()).toEqual(expected.sort());
    expect(keys).toContain("exp_h");
    expect(keys).not.toContain("exp1_t");
    expect(keys).not.toContain("craft_1");
  });

  it("leaves the missing-page texts out of what the owner can override", () => {
    expect(isOverridableKey("nf_h1")).toBe(false);
    expect(repairSetting("textOverrides", { nf_p: { en: "Mine" }, hero_l1: { en: "A" } })).toEqual({
      hero_l1: { en: "A" },
    });
  });

  it("groups with labels, unknown prefixes under Other", () => {
    const groups = getTextCatalog();
    expect(groups.find((g) => g.group === "hero")?.label).toBe("Hero");
    expect(groups.find((g) => g.group === "other")?.keys.map((k) => k.key)).toContain("scroll");
    expect(groups.every((g) => g.label && g.keys.length > 0)).toBe(true);
  });

  it("only allows catalogued keys", () => {
    expect(isOverridableKey("hero_l1")).toBe(true);
    for (const key of ["svc1_t", "craft_2", "exp2_s", "nope", "toString", "__proto__"]) {
      expect(isOverridableKey(key)).toBe(false);
    }
  });
});

describe("settings repair", () => {
  it("fills fields a row from an older version lacks", () => {
    const old = {
      availableForWork: false,
      behanceProfileUrl: "https://example.com/x",
      seoTitle: "t",
      seoDescription: "d",
    };
    expect(repairSetting("general", old)).toEqual({ ...old, showDownloadCounts: false });
  });

  it("drops fields that have moved away", () => {
    const skills = { ...DEFAULT_SETTINGS.skills, aiTools: ["One"], courses: ["gone"] };
    expect(repairSetting("skills", skills)).toEqual({
      meters: DEFAULT_SETTINGS.skills.meters,
      aiTools: ["One"],
    });
  });

  it("keeps the valid fields when one is broken", () => {
    const repaired = repairSetting("stats", { years: { value: 9 }, views: "lots" });
    expect(repaired.years).toEqual({ value: 9, suffix: "+" });
    expect(repaired.views).toEqual(DEFAULT_SETTINGS.stats.views);
  });

  it("falls back entirely on nonsense", () => {
    for (const stored of [null, 5, "x", []]) {
      expect(repairSetting("social", stored)).toEqual(DEFAULT_SETTINGS.social);
      expect(repairSetting("textOverrides", stored)).toEqual({});
    }
    expect(repairSetting("crafts", { not: "a list" })).toEqual(DEFAULT_SETTINGS.crafts);
  });

  it("drops overrides for keys that no longer exist", () => {
    expect(repairSetting("textOverrides", { hero_l1: { en: "A" }, gone: { en: "B" } })).toEqual({
      hero_l1: { en: "A" },
    });
  });

  it("accepts every default unchanged", () => {
    for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof typeof DEFAULT_SETTINGS)[]) {
      expect(repairSetting(key, DEFAULT_SETTINGS[key])).toEqual(DEFAULT_SETTINGS[key]);
    }
  });

  it("reproduces today's timeline and crafts", () => {
    expect(DEFAULT_SETTINGS.crafts).toHaveLength(8);
    const [work, degree, courses] = DEFAULT_SETTINGS.experience.scenes;
    expect(work).toMatchObject({ period: "2024 — PRESENT", tone: "orange", layout: "bullets" });
    expect(work!.body.map((b) => b.en)).toEqual([en.exp1_b1, en.exp1_b2, en.exp1_b3, en.exp1_b4]);
    expect(degree).toMatchObject({ period: "2020 — 2024", tone: "teal", layout: "paragraph" });
    expect(courses).toMatchObject({ period: "ONGOING", tone: "grey", layout: "chips" });
    expect(courses!.body).toHaveLength(5);
  });
});

describe("static logo sizes", () => {
  it("matches the files", async () => {
    expect(Object.keys(STATIC_LOGO_SIZES).sort()).toEqual(
      DEFAULT_CLIENTS.map((c) => c.logoPath).sort(),
    );
    for (const [logo, size] of Object.entries(STATIC_LOGO_SIZES)) {
      const meta = await sharp(path.join(process.cwd(), "public", logo)).metadata();
      expect({ width: meta.width, height: meta.height }).toEqual(size);
    }
  });
});

describe("download counting", () => {
  const headers = (values: Record<string, string>) => new Headers(values);

  it.each([
    { "sec-purpose": "prefetch;prerender" },
    { purpose: "prefetch" },
    { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" },
    { "user-agent": "facebookexternalhit/1.1" },
    { "user-agent": "WhatsApp/2.23" },
  ])("ignores %j", (values) => {
    expect(isUncounted(headers(values as unknown as Record<string, string>))).toBe(true);
  });

  it.each([
    { "user-agent": "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/130 Safari/537.36" },
    { "user-agent": "curl/8.5.0" },
    {},
  ])("counts %j", (values) => {
    expect(isUncounted(headers(values as unknown as Record<string, string>))).toBe(false);
  });
});

describe("rate limit subject", () => {
  it("never holds the address and changes daily", () => {
    vi.useRealTimers();
    const day = new Date("2026-01-01T10:00:00Z");
    const subject = rateLimitSubject("203.0.113.7", day);
    expect(subject).toMatch(/^[0-9a-f]{32}$/);
    expect(rateLimitSubject("203.0.113.7", new Date("2026-01-01T23:59:00Z"))).toBe(subject);
    expect(rateLimitSubject("203.0.113.7", new Date("2026-01-02T00:00:00Z"))).not.toBe(subject);
    expect(rateLimitSubject("203.0.113.8", day)).not.toBe(subject);
  });
});
