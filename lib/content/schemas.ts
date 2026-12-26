// Input validation for the content API. Plain module: the dashboard may reuse it.
import { z } from "zod";
import { PALETTE_KEYS, type PaletteKey } from "./palettes";
import { MAX_SLUG_LENGTH, SLUG_PATTERN } from "./slug";
import { isOverridableKey } from "./text-catalog";

export const MAX_URL_LENGTH = 2048;
export const MAX_REORDER_IDS = 2000;
export const MAX_BULK_IDS = 500;
export const MAX_SCREENSHOTS = 12;
/** "Delete unused files" spares anything uploaded this recently: a form may not have saved it yet. */
export const CLEANUP_MIN_AGE_MINUTES = 60;

// Postgres text cannot hold NUL.
const noNul = (value: string) => !value.includes("\u0000");
const NUL_MESSAGE = "Contains a character that cannot be stored";

const text = (max: number) => z.string().trim().max(max).refine(noNul, NUL_MESSAGE);
const requiredText = (max: number) => text(max).min(1, "Required");
/** Optional on create; on update `null` or "" clears it. */
const optionalText = (max: number) =>
  text(max)
    .transform((value) => value || null)
    .nullable()
    .optional();

/** Rejects what `URL` would silently repair or what could disguise the real host. */
export function isHttpUrl(value: string): boolean {
  const unsafe = (c: string) => c <= " " || c === "\u007f" || c === "\\";
  if (Array.from(value).some(unsafe) || !/^https?:\/\/[^/?#\\@]/i.test(value)) return false;
  try {
    const { protocol, hostname, username, password } = new URL(value);
    const web = protocol === "http:" || protocol === "https:";
    return web && hostname !== "" && username === "" && password === "";
  } catch {
    return false;
  }
}

const URL_MESSAGE = "Must be a full http:// or https:// address";
/** A site setting the owner may empty, which hides the link. Spaces alone are empty. */
const linkOrEmpty = text(MAX_URL_LENGTH).refine(
  (value) => value === "" || isHttpUrl(value),
  URL_MESSAGE,
);
const emailOrEmpty = text(254).refine(
  (value) => value === "" || z.email().safeParse(value).success,
  "Invalid email address",
);
const optionalUrl = text(MAX_URL_LENGTH)
  .refine((value) => value === "" || isHttpUrl(value), URL_MESSAGE)
  .transform((value) => value || null)
  .nullable()
  .optional();

const id = z.uuid();
const optionalId = id.nullable().optional();

export const slugSchema = z
  .string()
  .max(MAX_SLUG_LENGTH)
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens");
/** "" and null mean "not supplied": a slug is generated on create and left alone on update. */
const optionalSlug = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  slugSchema.optional(),
);

const tags = z
  .array(text(32))
  .max(100)
  .transform((list) => {
    const seen = new Map<string, string>();
    for (const tag of list) {
      if (tag && !seen.has(tag.toLowerCase())) seen.set(tag.toLowerCase(), tag);
    }
    return [...seen.values()];
  })
  .refine((list) => list.length <= 12, "At most 12 tags");

const status = z.enum(["draft", "published"]);
const scope = z.enum(["portfolio", "download"]);
const mediaType = z.enum(["video", "image", "link"]);
const palette = z.enum(PALETTE_KEYS as [PaletteKey, ...PaletteKey[]]);

const idList = (max: number) =>
  z
    .array(id)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, "Lists the same id twice");

export const reorderSchema = z.object({ ids: idList(MAX_REORDER_IDS) });

// Cut reviews
/** Optional visitor text: trimmed, empty means none. */
const visitorText = (max: number) =>
  text(max)
    .nullish()
    .transform((value) => value || null);

/** What a visitor posts. The `website` honeypot is read before this. */
export const reviewSubmitSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: visitorText(1000),
  authorName: visitorText(60),
  lang: z.enum(["en", "ar"]).default("en"),
  /** Made once by the browser and kept there: tells two phones behind one address apart. */
  visitorId: z.uuid().toLowerCase().optional(),
});
export type ReviewSubmit = z.output<typeof reviewSubmitSchema>;

export const reviewListQuerySchema = z.object({
  status: z.enum(["pending", "approved", "hidden", "all"]).default("all"),
  cut: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});
export type ReviewListQuery = z.output<typeof reviewListQuerySchema>;

export const reviewPatchSchema = z.object({ status: z.enum(["approved", "hidden"]) });
export const reviewBulkSchema = z.object({
  ids: z.array(z.uuid()).min(1).max(100),
  action: z.enum(["approve", "hide", "delete"]),
});
export type ReviewBulk = z.output<typeof reviewBulkSchema>;

// Site media
/** What `site_media.options` holds for the hero slot. */
export const heroOptionsSchema = z.object({
  visual: z.enum(["picture", "rings"]),
  style: z.enum(["cutout", "framed"]),
});
/** States the whole slot. `baseUpdatedAt` is the `updatedAt` the sender loaded, null before any save. */
export const heroUpdateSchema = heroOptionsSchema.extend({
  assetId: id.nullable(),
  baseUpdatedAt: z.string().max(40).nullable().optional(),
});
export type HeroOptions = z.output<typeof heroOptionsSchema>;
export type HeroUpdate = z.output<typeof heroUpdateSchema>;

/** States both slots of the before/after section; `baseUpdatedAt` as for the hero. */
export const gradeUpdateSchema = z
  .object({
    beforeId: id.nullable(),
    afterId: id.nullable(),
    baseUpdatedAt: z.string().max(40).nullable().optional(),
  })
  .refine((v) => v.beforeId === null || v.beforeId !== v.afterId, {
    path: ["afterId"],
    message: "Before and After cannot be the same file.",
  });
export type GradeUpdate = z.output<typeof gradeUpdateSchema>;

/** States the About section's slot. */
export const aboutUpdateSchema = z.object({
  assetId: id.nullable(),
  baseUpdatedAt: z.string().max(40).nullable().optional(),
});
export type AboutUpdate = z.output<typeof aboutUpdateSchema>;

// Categories
export const categoryCreateSchema = z.object({
  scope,
  name: requiredText(60),
  nameAr: optionalText(60),
  description: optionalText(500),
  slug: optionalSlug,
  isVisible: z.boolean().optional(),
});
export const categoryUpdateSchema = categoryCreateSchema.omit({ scope: true }).partial();
export const categoryReorderSchema = reorderSchema.extend({ scope });
export const categoryQuerySchema = z.object({ scope: scope.optional() });

// Portfolio
export const portfolioCreateSchema = z.object({
  title: requiredText(140),
  slug: optionalSlug,
  description: optionalText(4000),
  mediaType,
  mediaAssetId: optionalId,
  coverAssetId: optionalId,
  externalUrl: optionalUrl,
  metaLine: optionalText(80),
  badge: optionalText(24),
  tags: tags.optional(),
  palette: palette.optional(),
  categoryId: optionalId,
  isFeatured: z.boolean().optional(),
  status: status.optional(),
});
export const portfolioUpdateSchema = portfolioCreateSchema.partial();
export const portfolioQuerySchema = z.object({
  status: status.optional(),
  mediaType: mediaType.optional(),
  categoryId: z.union([z.literal("none"), id]).optional(),
  missing: z.literal("cover").optional(),
  q: text(140).optional(),
});
export const portfolioBulkSchema = z
  .object({
    ids: idList(MAX_BULK_IDS),
    action: z.enum(["publish", "unpublish", "delete", "set-category", "feature", "unfeature"]),
    categoryId: optionalId,
  })
  .refine((v) => v.action !== "set-category" || v.categoryId !== undefined, {
    path: ["categoryId"],
    message: "Required (null removes the category)",
  });

// Services
export const serviceCreateSchema = z.object({
  title: requiredText(140),
  description: requiredText(4000),
  titleAr: optionalText(140),
  descriptionAr: optionalText(4000),
  isVisible: z.boolean().optional(),
});
export const serviceUpdateSchema = serviceCreateSchema.partial();

// Clients
const logoHeight = z.int().min(16).max(120);
export const clientCreateSchema = z.object({
  name: requiredText(140),
  industry: optionalText(80),
  url: optionalUrl,
  logoAssetId: optionalId,
  logoStyle: z.enum(["mono", "original"]).optional(),
  wallHeight: logoHeight.optional(),
  marqueeHeight: logoHeight.optional(),
  showInWall: z.boolean().optional(),
  showInMarquee: z.boolean().optional(),
});
export const clientUpdateSchema = clientCreateSchema.partial();

// Downloads
export const downloadCreateSchema = z.object({
  title: requiredText(140),
  slug: optionalSlug,
  summary: optionalText(280),
  description: optionalText(20_000),
  categoryId: optionalId,
  coverAssetId: optionalId,
  tags: tags.optional(),
  fileTypeLabel: optionalText(24),
  docsUrl: optionalUrl,
  githubUrl: optionalUrl,
  isFeatured: z.boolean().optional(),
  status: status.optional(),
});
export const downloadUpdateSchema = downloadCreateSchema.partial();
export const downloadQuerySchema = z.object({
  status: status.optional(),
  categoryId: z.union([z.literal("none"), id]).optional(),
  q: text(140).optional(),
});
export const downloadBulkSchema = z
  .object({
    ids: idList(MAX_BULK_IDS),
    action: z.enum(["publish", "unpublish", "delete", "set-category"]),
    categoryId: optionalId,
  })
  .refine((v) => v.action !== "set-category" || v.categoryId !== undefined, {
    path: ["categoryId"],
    message: "Required (null removes the category)",
  });
export const screenshotsSchema = z.object({ assetIds: idList(MAX_SCREENSHOTS) });

const versionName = requiredText(32).regex(
  /^[0-9A-Za-z][0-9A-Za-z.+_\- ]*$/,
  "Start with a letter or number; letters, numbers, spaces and . + _ - only",
);
const releasedAt = z
  .union([z.iso.datetime({ offset: true }), z.iso.date()], { error: "Must be an ISO date" })
  .transform((value) => new Date(value));

export const versionCreateSchema = z.object({
  version: versionName,
  changelog: optionalText(10_000),
  releasedAt: releasedAt.optional(),
  makeCurrent: z.boolean().optional(),
});
export const versionUpdateSchema = z.object({
  version: versionName.optional(),
  changelog: optionalText(10_000),
  releasedAt: releasedAt.optional(),
  isCurrent: z.literal(true).optional(),
});

export const fileCreateSchema = z.object({
  assetId: id,
  label: optionalText(80),
  platform: optionalText(40),
  isPrimary: z.boolean().optional(),
});
export const fileUpdateSchema = z.object({
  assetId: id.optional(),
  label: optionalText(80),
  platform: optionalText(40),
  isPrimary: z.literal(true).optional(),
});

// Assets
export const assetListQuerySchema = z.object({
  kind: z.enum(["image", "video", "document", "archive", "code", "other"]).optional(),
  bucket: z.enum(["public", "private"]).optional(),
  purpose: text(40).optional(),
  usage: z.enum(["used", "unused"]).optional(),
  q: text(150).optional(),
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export const assetCleanupSchema = z.object({
  unused: z.boolean().optional(),
  pending: z.boolean().optional(),
  deleting: z.boolean().optional(),
});

// Settings
const localized = (max: number) => z.object({ en: requiredText(max), ar: text(max) });
const counterStat = z.object({ value: z.number().min(0).max(1_000_000_000), suffix: text(8) });
const unique = <T>(list: T[], key: (item: T) => string) =>
  new Set(list.map(key)).size === list.length;

const scene = z
  .object({
    id: slugSchema,
    period: requiredText(40),
    // Absent or "" shows `period` in Arabic too.
    periodAr: text(40).optional(),
    tone: z.enum(["orange", "teal", "grey"]),
    title: localized(140),
    subtitle: localized(200).nullable(),
    layout: z.enum(["bullets", "paragraph", "chips"]),
    body: z.array(localized(1000)).max(30),
  })
  .refine((s) => s.layout !== "paragraph" || s.body.length === 1, {
    path: ["body"],
    message: "A paragraph scene has exactly one entry",
  });

const overrideValue = z
  .string()
  .max(2000)
  .refine(noNul, NUL_MESSAGE)
  .optional();

export const textOverridesSchema = z
  .record(z.string(), z.object({ en: overrideValue, ar: overrideValue }))
  .superRefine((overrides, ctx) => {
    for (const key of Object.keys(overrides)) {
      if (!isOverridableKey(key)) {
        ctx.addIssue({ code: "custom", path: [key], message: "This text cannot be overridden" });
      }
    }
  })
  .transform((overrides) => {
    const kept: Record<string, { en?: string; ar?: string }> = {};
    for (const [key, value] of Object.entries(overrides)) {
      const entry: { en?: string; ar?: string } = {};
      if (value.en?.trim()) entry.en = value.en;
      if (value.ar?.trim()) entry.ar = value.ar;
      if (entry.en !== undefined || entry.ar !== undefined) kept[key] = entry;
    }
    return kept;
  });

export const settingsSchemas = {
  reviews: z.object({ enabled: z.boolean(), autoApprove: z.boolean() }),
  general: z.object({
    availableForWork: z.boolean(),
    behanceProfileUrl: linkOrEmpty,
    seoTitle: requiredText(140),
    seoDescription: requiredText(400),
    showDownloadCounts: z.boolean(),
  }),
  mediaGuard: z.object({ enabled: z.boolean() }),
  social: z.object({
    behance: linkOrEmpty,
    instagram: linkOrEmpty,
    tiktok: linkOrEmpty,
    linkedin: linkOrEmpty,
    whatsapp: linkOrEmpty,
    whatsappDisplay: text(40),
    email: emailOrEmpty,
  }),
  stats: z.object({
    years: counterStat,
    projects: counterStat,
    views: counterStat,
    brands: counterStat,
  }),
  skills: z.object({
    meters: z
      .array(
        z.object({
          name: requiredText(60),
          value: z.int().min(0).max(100),
          tone: z.enum(["orange", "teal"]),
        }),
      )
      .max(12),
    aiTools: z.array(requiredText(40)).max(30),
  }),
  crafts: z.array(localized(80)).max(30),
  experience: z.object({
    scenes: z
      .array(scene)
      .max(12)
      .refine((scenes) => unique(scenes, (s) => s.id), "Scene ids must be unique"),
  }),
  textOverrides: textOverridesSchema,
};

export type SettingsKey = keyof typeof settingsSchemas;
export const SETTINGS_KEYS = Object.keys(settingsSchemas) as SettingsKey[];
export const isSettingsKey = (value: string): value is SettingsKey =>
  Object.prototype.hasOwnProperty.call(settingsSchemas, value);

export type CategoryCreate = z.output<typeof categoryCreateSchema>;
export type CategoryUpdate = z.output<typeof categoryUpdateSchema>;
export type PortfolioCreate = z.output<typeof portfolioCreateSchema>;
export type PortfolioUpdate = z.output<typeof portfolioUpdateSchema>;
export type PortfolioQuery = z.output<typeof portfolioQuerySchema>;
export type PortfolioBulk = z.output<typeof portfolioBulkSchema>;
export type ServiceCreate = z.output<typeof serviceCreateSchema>;
export type ServiceUpdate = z.output<typeof serviceUpdateSchema>;
export type ClientCreate = z.output<typeof clientCreateSchema>;
export type ClientUpdate = z.output<typeof clientUpdateSchema>;
export type DownloadCreate = z.output<typeof downloadCreateSchema>;
export type DownloadUpdate = z.output<typeof downloadUpdateSchema>;
export type DownloadQuery = z.output<typeof downloadQuerySchema>;
export type DownloadBulk = z.output<typeof downloadBulkSchema>;
export type VersionCreate = z.output<typeof versionCreateSchema>;
export type VersionUpdate = z.output<typeof versionUpdateSchema>;
export type FileCreate = z.output<typeof fileCreateSchema>;
export type FileUpdate = z.output<typeof fileUpdateSchema>;
export type AssetListQuery = z.output<typeof assetListQuerySchema>;
export type AssetCleanup = z.output<typeof assetCleanupSchema>;
