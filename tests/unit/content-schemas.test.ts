import { describe, expect, it } from "vitest";
import type { z } from "zod";
import { DEFAULT_SETTINGS } from "@/lib/content/defaults";
import * as s from "@/lib/content/schemas";

const uuid = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
const other = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f12";
const long = (n: number) => "a".repeat(n);

type Table = [name: string, schema: z.ZodType, accept: unknown[], reject: unknown[]];

const scene = DEFAULT_SETTINGS.experience.scenes[0]!;

const tables: Table[] = [
  [
    "categoryCreate",
    s.categoryCreateSchema,
    [{ scope: "portfolio", name: " A " }, { scope: "download", name: "B", slug: "", nameAr: "" }],
    [{ name: "A" }, { scope: "x", name: "A" }, { scope: "portfolio", name: " " },
     { scope: "portfolio", name: long(61) }, { scope: "portfolio", name: "A", slug: "Bad Slug" }],
  ],
  ["categoryUpdate", s.categoryUpdateSchema, [{}, { isVisible: false }], [{ name: "" }, { name: null }]],
  ["categoryReorder", s.categoryReorderSchema, [{ scope: "download", ids: [uuid] }], [{ ids: [uuid] }]],
  ["categoryQuery", s.categoryQuerySchema, [{}, { scope: "portfolio" }], [{ scope: "all" }]],
  [
    "portfolioCreate",
    s.portfolioCreateSchema,
    [{ title: "T", mediaType: "link" },
     { title: "T", mediaType: "video", tags: ["a"], palette: "steel", externalUrl: "", categoryId: null }],
    [{ mediaType: "link" }, { title: "T" }, { title: long(141), mediaType: "link" },
     { title: "T", mediaType: "audio" }, { title: "T\u0000", mediaType: "link" },
     { title: "T", mediaType: "link", description: long(4001) },
     { title: "T", mediaType: "link", metaLine: long(81) },
     { title: "T", mediaType: "link", badge: long(25) },
     { title: "T", mediaType: "link", tags: [long(33)] },
     { title: "T", mediaType: "link", tags: Array.from({ length: 13 }, (_, i) => `t${i}`) },
     { title: "T", mediaType: "link", palette: "beige" },
     { title: "T", mediaType: "link", mediaAssetId: "nope" },
     { title: "T", mediaType: "link", slug: long(81) },
     { title: "T", mediaType: "link", status: "live" }],
  ],
  ["portfolioUpdate", s.portfolioUpdateSchema, [{}, { coverAssetId: null }], [{ title: null }]],
  [
    "portfolioQuery",
    s.portfolioQuerySchema,
    [{}, { categoryId: "none", missing: "cover" }, { categoryId: uuid, q: "x" }],
    [{ categoryId: "x" }, { missing: "media" }],
  ],
  [
    "portfolioBulk",
    s.portfolioBulkSchema,
    [{ ids: [uuid], action: "feature" }, { ids: [uuid], action: "set-category", categoryId: null }],
    [{ ids: [uuid], action: "set-category" }, { ids: [uuid, uuid], action: "delete" },
     { ids: [uuid], action: "archive" }],
  ],
  ["reorder", s.reorderSchema, [{ ids: [] }, { ids: [uuid, other] }], [{ ids: ["1"] }, { ids: [uuid, uuid] }, {}]],
  ["serviceCreate", s.serviceCreateSchema, [{ title: "T", description: "D" }],
    [{ title: "T" }, { title: "T", description: "" }]],
  ["serviceUpdate", s.serviceUpdateSchema, [{ titleAr: null }], [{ description: "" }]],
  [
    "clientCreate",
    s.clientCreateSchema,
    [{ name: "N" }, { name: "N", wallHeight: 16, marqueeHeight: 120, url: "https://a.example" }, { name: "N", logoStyle: "original" }],
    [{}, { name: "N", logoStyle: "colour" }, { name: "N", wallHeight: 15 }, { name: "N", marqueeHeight: 121 }, { name: "N", wallHeight: 20.5 }],
  ],
  ["clientUpdate", s.clientUpdateSchema, [{ logoAssetId: null }], [{ name: "" }]],
  [
    "downloadCreate",
    s.downloadCreateSchema,
    [{ title: "T" }, { title: "T", docsUrl: "http://a.example/x", githubUrl: null }],
    [{ title: "T", summary: long(281) }, { title: "T", description: long(20_001) }],
  ],
  ["downloadUpdate", s.downloadUpdateSchema, [{}], [{ status: "x" }]],
  ["downloadQuery", s.downloadQuerySchema, [{ status: "draft" }], [{ status: "all" }]],
  ["downloadBulk", s.downloadBulkSchema, [{ ids: [], action: "publish" }],
    [{ ids: [], action: "feature" }, { ids: [], action: "set-category" }]],
  ["screenshots", s.screenshotsSchema, [{ assetIds: [] }, { assetIds: [uuid] }],
    [{ assetIds: [uuid, uuid] }, { assetIds: Array.from({ length: 13 }, () => uuid) }, {}]],
  [
    "versionCreate",
    s.versionCreateSchema,
    [{ version: "1.0.0" }, { version: "v2 beta_1+x-y", releasedAt: "2026-01-02" },
     { version: "1", releasedAt: "2026-01-02T10:00:00+02:00", makeCurrent: false }],
    [{}, { version: "-1" }, { version: "1/2" }, { version: long(33) },
     { version: "1", releasedAt: "yesterday" }, { version: "1", changelog: long(10_001) }],
  ],
  ["versionUpdate", s.versionUpdateSchema, [{}, { isCurrent: true }], [{ isCurrent: false }]],
  ["fileCreate", s.fileCreateSchema, [{ assetId: uuid }],
    [{}, { assetId: uuid, label: long(81) }, { assetId: uuid, platform: long(41) }]],
  ["fileUpdate", s.fileUpdateSchema, [{}, { isPrimary: true }], [{ isPrimary: false }, { assetId: null }]],
  ["assetListQuery", s.assetListQuerySchema, [{}, { limit: "100", usage: "unused" }],
    [{ limit: "101" }, { limit: "0" }, { bucket: "x" }]],
  ["assetCleanup", s.assetCleanupSchema, [{}, { unused: true }], [{ unused: "yes" }]],
];

describe.each(tables)("%s schema", (_name, schema, accept, reject) => {
  it.each(accept.map((v) => [v]))("accepts %j", (value) => {
    expect(schema.safeParse(value).error?.issues).toBeUndefined();
  });
  it.each(reject.map((v) => [v]))("rejects %j", (value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});

describe("normalisation", () => {
  it("trims, nulls empty text and de-duplicates tags without regard to case", () => {
    const parsed = s.portfolioCreateSchema.parse({
      title: "  T  ",
      mediaType: "link",
      description: "   ",
      slug: "",
      tags: [" Ad ", "ad", "", "AD", "Reel"],
    });
    expect(parsed).toEqual({ title: "T", mediaType: "link", description: null, tags: ["Ad", "Reel"] });
  });

  it("leaves absent fields absent, so a patch touches only what it names", () => {
    expect(s.portfolioUpdateSchema.parse({ badge: "" })).toEqual({ badge: null });
    expect(s.downloadUpdateSchema.parse({})).toEqual({});
  });
});

describe("URL fields", () => {
  const bad = [
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,x",
    "ftp://a.example",
    "//a.example",
    "/relative",
    "a.example",
    "http://",
    "https://google.com@evil.com",
    "https://user:secret@a.example/",
    "https:///evil",
    "https://\\\\evil",
    "https://a.example/\\evil",
    "https://a.com\nx",
    "https://a.co\tm/",
    "https://a.example/a b",
    "https://a.example/\u007f",
    "https://?q=1",
    "https://#x",
    `https://a.example/${long(2048)}`,
  ];
  const fields: [string, (url: string) => boolean][] = [
    ["externalUrl", (u) => s.portfolioCreateSchema.safeParse({ title: "T", mediaType: "link", externalUrl: u }).success],
    ["docsUrl", (u) => s.downloadCreateSchema.safeParse({ title: "T", docsUrl: u }).success],
    ["githubUrl", (u) => s.downloadCreateSchema.safeParse({ title: "T", githubUrl: u }).success],
    ["client url", (u) => s.clientCreateSchema.safeParse({ name: "N", url: u }).success],
    ["social", (u) => s.settingsSchemas.social.safeParse({ ...DEFAULT_SETTINGS.social, instagram: u }).success],
    ["behanceProfileUrl", (u) => s.settingsSchemas.general.safeParse({ ...DEFAULT_SETTINGS.general, behanceProfileUrl: u }).success],
  ];
  it.each(fields)("%s accepts only http and https", (_name, accepts) => {
    const good = [
      "https://a.example/path?q=1",
      "HTTP://a.example",
      "https://a.example:8443/a/b#part",
      "http://localhost:3000?x=1&y=%20z",
      "https://a.example/%E2%9C%93?mail=a@b.example",
      "https://bücher.example/straße",
      "https://مثال.إختبار/صفحة",
      "https://www.behance.net/gallery/1/a_b-c~d",
    ];
    for (const url of good) expect([url, accepts(url)]).toEqual([url, true]);
    for (const url of bad) expect([url, accepts(url)]).toEqual([url, false]);
  });
});

describe("settings schemas", () => {
  it("accept the defaults", () => {
    for (const key of s.SETTINGS_KEYS) {
      expect(s.settingsSchemas[key].safeParse(DEFAULT_SETTINGS[key]).error?.issues).toBeUndefined();
    }
  });

  it.each([
    ["general", { ...DEFAULT_SETTINGS.general, showDownloadCounts: "yes" }],
    ["social", { ...DEFAULT_SETTINGS.social, email: "not-an-email" }],
    ["stats", { ...DEFAULT_SETTINGS.stats, years: { value: -1, suffix: "" } }],
    ["skills", { meters: [{ name: "x", value: 101, tone: "teal" }], aiTools: [] }],
    ["crafts", [{ en: "", ar: "" }]],
    ["experience", { scenes: [scene, scene] }],
    ["experience", { scenes: [{ ...scene, layout: "paragraph" }] }],
    ["experience", { scenes: [{ ...scene, id: "Not A Slug" }] }],
    ["textOverrides", { svc1_t: { en: "x" } }],
    ["textOverrides", { hero_l1: { en: long(2001) } }],
  ] as const)("reject a bad %s", (key, value) => {
    expect(s.settingsSchemas[key].safeParse(value).success).toBe(false);
  });

  it("removes blank overrides", () => {
    expect(
      s.textOverridesSchema.parse({ hero_l1: { en: "  ", ar: "x" }, hero_l2: { en: "" } }),
    ).toEqual({ hero_l1: { ar: "x" } });
  });
});

describe("a scene's Arabic period", () => {
  const parse = (periodAr?: string) => {
    const { periodAr: _, ...bare } = scene;
    return s.settingsSchemas.experience.safeParse({ scenes: [{ ...bare, ...(periodAr === undefined ? {} : { periodAr }) }] });
  };

  it("may be left out, as in settings saved before it existed", () => {
    const result = parse();
    expect(result.success).toBe(true);
    expect(result.data!.scenes[0]).not.toHaveProperty("periodAr");
  });

  it("may be empty, and is trimmed", () => {
    expect(parse("").data!.scenes[0]!.periodAr).toBe("");
    expect(parse("  مستمر ").data!.scenes[0]!.periodAr).toBe("مستمر");
  });

  it("holds 40 characters and no more", () => {
    expect(parse("ا".repeat(40)).success).toBe(true);
    expect(parse("ا".repeat(41)).success).toBe(false);
  });
});
