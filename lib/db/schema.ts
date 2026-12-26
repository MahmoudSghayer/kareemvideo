// Loaded by drizzle-kit as well as the app: no server-only or path-alias imports here.
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => timestamptz("created_at").notNull().defaultNow();
const updatedAt = () =>
  timestamptz("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
const sortOrder = () => integer("sort_order").notNull().default(0);
const tags = () =>
  text("tags")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`);
const counter = (name: string) => bigint(name, { mode: "number" }).notNull().default(0);

export const adminCredentials = pgTable(
  "admin_credentials",
  {
    id: smallint("id").primaryKey().default(1),
    pinHash: text("pin_hash").notNull(),
    pinUpdatedAt: timestamptz("pin_updated_at").notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [check("admin_credentials_single_row", sql`${t.id} = 1`)],
);

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: timestamptz("last_seen_at").notNull().defaultNow(),
    expiresAt: timestamptz("expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
  },
  (t) => [index("admin_sessions_expires_at_idx").on(t.expiresAt)],
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    ip: text("ip").notNull(),
    kind: text("kind", { enum: ["login", "setup", "change-pin"] }).notNull(),
    success: boolean("success").notNull(),
    deviceId: uuid("device_id"),
    createdAt: createdAt(),
  },
  (t) => [
    check("login_attempts_kind_check", sql`${t.kind} IN ('login','setup','change-pin')`),
    index("login_attempts_created_at_idx").on(t.createdAt),
    index("login_attempts_ip_created_at_idx").on(t.ip, t.createdAt),
    index("login_attempts_device_id_created_at_idx").on(t.deviceId, t.createdAt),
  ],
);

// Browsers that have signed in before. They pick a rate-limit counter and grant nothing else.
export const adminDevices = pgTable("admin_devices", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: createdAt(),
  lastUsedAt: timestamptz("last_used_at").notNull().defaultNow(),
});

export const categories = pgTable(
  "categories",
  {
    id: id(),
    scope: text("scope", { enum: ["portfolio", "download"] }).notNull(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar"),
    description: text("description"),
    sortOrder: sortOrder(),
    isVisible: boolean("is_visible").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("categories_scope_check", sql`${t.scope} IN ('portfolio','download')`),
    unique("categories_scope_slug_unique").on(t.scope, t.slug),
    index("categories_scope_sort_order_idx").on(t.scope, t.sortOrder),
  ],
);

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: id(),
    bucket: text("bucket", { enum: ["public", "private"] }).notNull(),
    storageKey: text("storage_key").notNull().unique(),
    purpose: text("purpose").notNull(),
    kind: text("kind", {
      enum: ["image", "video", "document", "archive", "code", "other"],
    }).notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    ext: text("ext").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    width: integer("width"),
    height: integer("height"),
    durationSeconds: real("duration_seconds"),
    blurDataUrl: text("blur_data_url"),
    status: text("status", { enum: ["pending", "ready", "deleting"] })
      .notNull()
      .default("pending"),
    uploadId: text("upload_id"),
    partSize: bigint("part_size", { mode: "number" }),
    partCount: integer("part_count"),
    etag: text("etag"),
    /** While set, a signed single-PUT link may still be alive or has not been re-checked since. */
    linkExpiresAt: timestamptz("link_expires_at"),
    brokenAt: timestamptz("broken_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("media_assets_bucket_check", sql`${t.bucket} IN ('public','private')`),
    check(
      "media_assets_kind_check",
      sql`${t.kind} IN ('image','video','document','archive','code','other')`,
    ),
    check("media_assets_status_check", sql`${t.status} IN ('pending','ready','deleting')`),
    index("media_assets_status_created_at_idx").on(t.status, t.createdAt),
    index("media_assets_kind_idx").on(t.kind),
  ],
);

export const portfolioItems = pgTable(
  "portfolio_items",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description"),
    mediaType: text("media_type", { enum: ["video", "image", "link"] })
      .notNull()
      .default("link"),
    mediaAssetId: uuid("media_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    coverAssetId: uuid("cover_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    externalUrl: text("external_url"),
    metaLine: text("meta_line"),
    badge: text("badge"),
    tags: tags(),
    palette: text("palette").notNull().default("teal-ember"),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    isFeatured: boolean("is_featured").notNull().default(false),
    status: text("status", { enum: ["draft", "published"] })
      .notNull()
      .default("draft"),
    sortOrder: sortOrder(),
    publishedAt: timestamptz("published_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("portfolio_items_media_type_check", sql`${t.mediaType} IN ('video','image','link')`),
    check("portfolio_items_status_check", sql`${t.status} IN ('draft','published')`),
    index("portfolio_items_status_sort_order_idx").on(t.status, t.sortOrder),
    index("portfolio_items_category_id_idx").on(t.categoryId),
    uniqueIndex("portfolio_items_media_asset_id_unique").on(t.mediaAssetId),
    uniqueIndex("portfolio_items_cover_asset_id_unique").on(t.coverAssetId),
  ],
);

export const services = pgTable("services", {
  id: id(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  titleAr: text("title_ar"),
  descriptionAr: text("description_ar"),
  sortOrder: sortOrder(),
  isVisible: boolean("is_visible").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const clients = pgTable("clients", {
  id: id(),
  name: text("name").notNull(),
  industry: text("industry"),
  url: text("url"),
  logoAssetId: uuid("logo_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
  logoPath: text("logo_path"),
  logoStyle: text("logo_style", { enum: ["mono", "original"] }).notNull().default("mono"),
  wallHeight: integer("wall_height").notNull().default(52),
  marqueeHeight: integer("marquee_height").notNull().default(44),
  showInWall: boolean("show_in_wall").notNull().default(true),
  showInMarquee: boolean("show_in_marquee").notNull().default(true),
  sortOrder: sortOrder(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("clients_logo_asset_id_unique").on(t.logoAssetId)]);

export const downloads = pgTable(
  "downloads",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    summary: text("summary"),
    description: text("description"),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    coverAssetId: uuid("cover_asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    tags: tags(),
    fileTypeLabel: text("file_type_label"),
    docsUrl: text("docs_url"),
    githubUrl: text("github_url"),
    isFeatured: boolean("is_featured").notNull().default(false),
    status: text("status", { enum: ["draft", "published"] })
      .notNull()
      .default("draft"),
    sortOrder: sortOrder(),
    downloadCount: counter("download_count"),
    publishedAt: timestamptz("published_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("downloads_status_check", sql`${t.status} IN ('draft','published')`),
    index("downloads_status_sort_order_idx").on(t.status, t.sortOrder),
    index("downloads_category_id_idx").on(t.categoryId),
    uniqueIndex("downloads_cover_asset_id_unique").on(t.coverAssetId),
  ],
);

export const downloadVersions = pgTable(
  "download_versions",
  {
    id: id(),
    downloadId: uuid("download_id")
      .notNull()
      .references(() => downloads.id, { onDelete: "cascade" }),
    version: text("version").notNull(),
    changelog: text("changelog"),
    releasedAt: timestamptz("released_at").notNull().defaultNow(),
    isCurrent: boolean("is_current").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    unique("download_versions_download_id_version_unique").on(t.downloadId, t.version),
    uniqueIndex("download_versions_one_current_idx")
      .on(t.downloadId)
      .where(sql`${t.isCurrent}`),
  ],
);

export const downloadFiles = pgTable(
  "download_files",
  {
    id: id(),
    versionId: uuid("version_id")
      .notNull()
      .references(() => downloadVersions.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    label: text("label"),
    platform: text("platform"),
    sortOrder: sortOrder(),
    isPrimary: boolean("is_primary").notNull().default(false),
    downloadCount: counter("download_count"),
    createdAt: createdAt(),
  },
  (t) => [
    index("download_files_version_id_sort_order_idx").on(t.versionId, t.sortOrder),
    uniqueIndex("download_files_asset_id_unique").on(t.assetId),
  ],
);

export const downloadScreenshots = pgTable("download_screenshots", {
  id: id(),
  downloadId: uuid("download_id")
    .notNull()
    .references(() => downloads.id, { onDelete: "cascade" }),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => mediaAssets.id, { onDelete: "restrict" }),
  sortOrder: sortOrder(),
}, (t) => [uniqueIndex("download_screenshots_asset_id_unique").on(t.assetId)]);

export const downloadEvents = pgTable(
  "download_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    downloadId: uuid("download_id")
      .notNull()
      .references(() => downloads.id, { onDelete: "cascade" }),
    fileId: uuid("file_id").references(() => downloadFiles.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("download_events_created_at_idx").on(t.createdAt),
    index("download_events_download_id_created_at_idx").on(t.downloadId, t.createdAt),
  ],
);

export const rateLimitEvents = pgTable(
  "rate_limit_events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    bucket: text("bucket").notNull(),
    subject: text("subject").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("rate_limit_events_bucket_subject_created_at_idx").on(t.bucket, t.subject, t.createdAt),
    index("rate_limit_events_created_at_idx").on(t.createdAt),
  ],
);

export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});

// One row per named place on the site that holds a picture. A later place needs no new table.
export const siteMedia = pgTable(
  "site_media",
  {
    slot: text("slot", { enum: ["hero", "grade-before", "grade-after", "about"] }).primaryKey(),
    assetId: uuid("asset_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    options: jsonb("options").notNull().default(sql`'{}'::jsonb`),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("site_media_slot_check", sql`${t.slot} IN ('hero', 'grade-before', 'grade-after', 'about')`),
    uniqueIndex("site_media_asset_id_unique").on(t.assetId),
  ],
);

export type SiteMediaRow = typeof siteMedia.$inferSelect;
export const cutReviews = pgTable(
  "cut_reviews",
  {
    id: id(),
    portfolioItemId: uuid("portfolio_item_id")
      .notNull()
      .references(() => portfolioItems.id, { onDelete: "cascade" }),
    rating: smallint("rating").notNull(),
    comment: text("comment"),
    authorName: text("author_name"),
    status: text("status", { enum: ["pending", "approved", "hidden"] }).notNull(),
    /** A salted hash of the visitor's address, never the address. */
    visitorHash: text("visitor_hash").notNull(),
    lang: text("lang", { enum: ["en", "ar"] }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("cut_reviews_rating_check", sql`${t.rating} BETWEEN 1 AND 5`),
    check("cut_reviews_status_check", sql`${t.status} IN ('pending','approved','hidden')`),
    check("cut_reviews_lang_check", sql`${t.lang} IN ('en','ar')`),
    unique("cut_reviews_portfolio_item_id_visitor_hash_unique").on(t.portfolioItemId, t.visitorHash),
    index("cut_reviews_portfolio_item_id_status_idx").on(t.portfolioItemId, t.status),
    index("cut_reviews_status_created_at_idx").on(t.status, t.createdAt),
  ],
);

export type CutReviewRow = typeof cutReviews.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
export type CategoryRow = typeof categories.$inferSelect;
export type MediaAssetRow = typeof mediaAssets.$inferSelect;
export type PortfolioItemRow = typeof portfolioItems.$inferSelect;
export type ServiceRow = typeof services.$inferSelect;
export type ClientRow = typeof clients.$inferSelect;
export type DownloadRow = typeof downloads.$inferSelect;
export type DownloadVersionRow = typeof downloadVersions.$inferSelect;
export type DownloadFileRow = typeof downloadFiles.$inferSelect;
export type DownloadScreenshotRow = typeof downloadScreenshots.$inferSelect;

/** Objects of deleted assets that a still-valid upload link could bring back. */
export const storageTombstones = pgTable("storage_tombstones", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  bucket: text("bucket", { enum: ["public", "private"] }).notNull(),
  storageKey: text("storage_key").notNull().unique(),
  deleteAfter: timestamptz("delete_after").notNull(),
});
