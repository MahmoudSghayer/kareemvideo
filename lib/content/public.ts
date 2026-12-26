// What the public pages read. One policy for cached and uncached getters when data is missing:
// no database configured, or a query failing during `next build`, gives the built-in content; a query
// failing at run time throws, so built-in content never replaces the owner's. Next then keeps the last
// good page on a timed regeneration; right after an admin save there is none, and the request fails.
import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { unstable_cache } from "next/cache";
import { getDb } from "@/lib/db/client";
import {
  categories,
  clients,
  downloadFiles,
  downloads,
  downloadScreenshots,
  downloadVersions,
  mediaAssets,
  portfolioItems,
  services,
  siteMedia,
  type SiteMediaRow,
  type CategoryRow,
  type DownloadRow,
  type MediaAssetRow,
} from "@/lib/db/schema";
import { isDbConfigured } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { publicUrlFor } from "@/lib/storage/assets";
import {
  DEFAULT_CLIENTS,
  DEFAULT_PORTFOLIO_CATEGORIES,
  DEFAULT_PORTFOLIO_ITEMS,
  DEFAULT_SERVICES,
  DEFAULT_SETTINGS,
  STATIC_LOGO_SIZES,
  type SiteSettings,
} from "./defaults";
import { cutRatings } from "./cut-reviews";
import { GRADE_SLOTS } from "./grade";
import { DEFAULT_HERO_OPTIONS, heroOptions } from "./hero";
import { DEFAULT_PALETTE, isPaletteKey } from "./palettes";
import { CONTENT_TAG } from "./revalidate";
import { getSiteSettings } from "./settings";
import { slugify, SLUG_PATTERN } from "./slug";
import type {
  HomeContent,
  PublicCategory,
  PublicClient,
  PublicDownloadCard,
  PublicDownloadDetail,
  PublicDownloadFile,
  PublicGrade,
  PublicHero,
  PublicPicture,
  PublicImage,
  PublicPortfolioItem,
  PublicService,
} from "./types";
import { isPubliclyVisible } from "./visibility";

export type DownloadsIndex = { categories: PublicCategory[]; items: PublicDownloadCard[] };
export type DownloadSlug = { slug: string; updatedAt: string };

const REVALIDATE_SECONDS = 300;
const FEATURED_DOWNLOADS = 3;
const DEFAULT_HERO: PublicHero = { visual: DEFAULT_HERO_OPTIONS.visual, picture: null };

const toCategory = (row: CategoryRow): PublicCategory => ({
  id: row.id,
  slug: row.slug,
  name: row.name,
  nameAr: row.nameAr,
  description: row.description,
});

function toImage(asset: MediaAssetRow | undefined): PublicImage | null {
  const url = asset ? publicUrlFor(asset) : null;
  if (!asset || !url) return null;
  return { url, width: asset.width, height: asset.height, blurDataUrl: asset.blurDataUrl };
}

async function assetMap(ids: (string | null)[]): Promise<Map<string, MediaAssetRow>> {
  const wanted = ids.filter((id): id is string => id !== null);
  if (wanted.length === 0) return new Map();
  const rows = await getDb().select().from(mediaAssets).where(inArray(mediaAssets.id, wanted));
  return new Map(rows.map((r) => [r.id, r]));
}

async function categoryRows(scope: "portfolio" | "download"): Promise<CategoryRow[]> {
  return getDb()
    .select()
    .from(categories)
    .where(eq(categories.scope, scope))
    .orderBy(asc(categories.sortOrder), asc(categories.createdAt));
}

/** Visible categories that have at least one public item. */
function usedCategories(rows: CategoryRow[], items: { categoryId: string | null }[]) {
  const used = new Set(items.map((i) => i.categoryId));
  return rows.filter((c) => c.isVisible && used.has(c.id)).map(toCategory);
}

async function queryPortfolio(showRatings: boolean): Promise<HomeContent["portfolio"]> {
  const cats = await categoryRows("portfolio");
  const byId = new Map(cats.map((c) => [c.id, c]));
  const rows = (
    await getDb()
      .select()
      .from(portfolioItems)
      .orderBy(
        desc(portfolioItems.isFeatured),
        asc(portfolioItems.sortOrder),
        desc(portfolioItems.createdAt),
      )
  ).filter((row) =>
    isPubliclyVisible(row.status, row.categoryId ? (byId.get(row.categoryId) ?? null) : null),
  );
  const assets = await assetMap(rows.flatMap((r) => [r.mediaAssetId, r.coverAssetId]));
  const ratings = await cutRatings(showRatings ? rows.map((r) => r.id) : []);

  const items = rows.map((row): PublicPortfolioItem => {
    const asset = row.mediaAssetId ? assets.get(row.mediaAssetId) : undefined;
    const url = asset ? publicUrlFor(asset) : null;
    const cover = toImage(row.coverAssetId ? assets.get(row.coverAssetId) : undefined);
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      mediaType: row.mediaType,
      media:
        asset && url
          ? {
              url,
              mimeType: asset.mimeType,
              width: asset.width,
              height: asset.height,
              durationSeconds: asset.durationSeconds,
            }
          : null,
      cover: cover ?? (row.mediaType === "image" ? toImage(asset) : null),
      externalUrl: row.externalUrl,
      metaLine: row.metaLine,
      badge: row.badge,
      tags: row.tags,
      palette: isPaletteKey(row.palette) ? row.palette : DEFAULT_PALETTE,
      categoryId: row.categoryId,
      isFeatured: row.isFeatured,
      rating: ratings.get(row.id) ?? null,
    };
  });
  return { categories: usedCategories(cats, items), items };
}

interface LoadedDownload {
  card: PublicDownloadCard;
  row: DownloadRow;
  versions: PublicDownloadDetail["versions"];
}

/** Every public download with something to download, featured first, then by the owner's order, then newest. */
async function queryDownloads(showCounts: boolean, slug?: string): Promise<LoadedDownload[]> {
  const db = getDb();
  const cats = await categoryRows("download");
  const byId = new Map(cats.map((c) => [c.id, c]));
  const rows = (
    await db
      .select()
      .from(downloads)
      .where(
        and(
          eq(downloads.status, "published"),
          slug === undefined ? undefined : eq(downloads.slug, slug),
        ),
      )
      .orderBy(desc(downloads.isFeatured), asc(downloads.sortOrder), desc(downloads.createdAt))
  ).filter((row) =>
    isPubliclyVisible(row.status, row.categoryId ? (byId.get(row.categoryId) ?? null) : null),
  );
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const versionRows = await db
    .select()
    .from(downloadVersions)
    .where(inArray(downloadVersions.downloadId, ids))
    .orderBy(desc(downloadVersions.releasedAt), desc(downloadVersions.createdAt));
  const fileRows = versionRows.length
    ? await db
        .select({ file: downloadFiles, asset: mediaAssets })
        .from(downloadFiles)
        .innerJoin(mediaAssets, eq(mediaAssets.id, downloadFiles.assetId))
        .where(
          inArray(
            downloadFiles.versionId,
            versionRows.map((v) => v.id),
          ),
        )
        .orderBy(asc(downloadFiles.sortOrder), asc(downloadFiles.createdAt))
    : [];
  const covers = await assetMap(rows.map((r) => r.coverAssetId));

  return rows.flatMap((row) => {
    // A version whose files are not uploaded yet is not public.
    const listed = versionRows
      .filter((v) => v.downloadId === row.id)
      .map((v) => ({
        id: v.id,
        version: v.version,
        changelog: v.changelog,
        releasedAt: v.releasedAt.toISOString(),
        isCurrent: v.isCurrent,
        files: fileRows
          .filter((f) => f.file.versionId === v.id && f.asset.status === "ready" && !f.asset.brokenAt)
          .map(
            ({ file, asset }): PublicDownloadFile => ({
              id: file.id,
              label: file.label,
              platform: file.platform,
              filename: asset.originalName,
              ext: asset.ext,
              kind: asset.kind,
              sizeBytes: asset.sizeBytes,
              isPrimary: file.isPrimary,
            }),
          ),
      }))
      .filter((v) => v.files.length > 0);
    // A new version is current before its first file arrives; an older one stands in until then.
    const current = listed.find((v) => v.isCurrent) ?? listed[0];
    if (!current) return [];
    const versions = listed.map((v) => ({ ...v, isCurrent: v === current }));
    const primary = current.files.find((f) => f.isPrimary) ?? current.files[0];
    const category = row.categoryId ? byId.get(row.categoryId) : undefined;
    const card: PublicDownloadCard = {
      id: row.id,
      slug: row.slug,
      title: row.title,
      summary: row.summary,
      tags: row.tags,
      fileTypeLabel: row.fileTypeLabel ?? primary?.ext.toUpperCase() ?? "FILE",
      isFeatured: row.isFeatured,
      category: category ? toCategory(category) : null,
      cover: toImage(row.coverAssetId ? covers.get(row.coverAssetId) : undefined),
      currentVersion: {
        version: current.version,
        releasedAt: current.releasedAt,
        totalSizeBytes: current.files.reduce((sum, f) => sum + f.sizeBytes, 0),
        fileCount: current.files.length,
        primaryFileId: primary?.id ?? null,
      },
      downloadCount: showCounts ? row.downloadCount : null,
      publishedAt: (row.publishedAt ?? row.createdAt).toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
    return [{ card, row, versions }];
  });
}

async function queryHero(): Promise<PublicHero> {
  const [row] = await getDb().select().from(siteMedia).where(eq(siteMedia.slot, "hero"));
  const { visual, style } = heroOptions(row);
  const asset = row?.assetId ? (await assetMap([row.assetId])).get(row.assetId) : undefined;
  const url = asset ? publicUrlFor(asset) : null;
  return {
    visual,
    picture: url && asset?.width && asset.height ? { url, width: asset.width, height: asset.height, style } : null,
  };
}

/** The picture in each of these slots that can be shown, null for the others, in the order asked. */
async function slotPictures(slots: SiteMediaRow["slot"][]): Promise<(PublicPicture | null)[]> {
  const rows = await getDb().select().from(siteMedia).where(inArray(siteMedia.slot, slots));
  const assets = await assetMap(rows.map((row) => row.assetId));
  return slots.map((slot) => {
    const id = rows.find((row) => row.slot === slot)?.assetId;
    const asset = id ? assets.get(id) : undefined;
    const url = asset ? publicUrlFor(asset) : null;
    return url && asset?.width && asset.height ? { url, width: asset.width, height: asset.height } : null;
  });
}

/** Both pictures or none: one of the owner's is never paired with a built-in one. */
async function queryGrade(): Promise<PublicGrade | null> {
  const [before, after] = await slotPictures([GRADE_SLOTS.before, GRADE_SLOTS.after]);
  return before && after ? { before, after } : null;
}

async function queryHomeContent(): Promise<HomeContent> {
  const db = getDb();
  const settings = await getSiteSettings();
  const portfolio = await queryPortfolio(settings.reviews.enabled);
  const serviceRows = await db
    .select()
    .from(services)
    .where(eq(services.isVisible, true))
    .orderBy(asc(services.sortOrder), asc(services.createdAt));
  const clientRows = await db
    .select()
    .from(clients)
    .orderBy(asc(clients.sortOrder), asc(clients.createdAt));
  const logos = await assetMap(clientRows.map((c) => c.logoAssetId));
  const loaded = await queryDownloads(settings.general.showDownloadCounts);

  const publicClients = clientRows.flatMap((row) => {
    const asset = row.logoAssetId ? logos.get(row.logoAssetId) : undefined;
    const uploaded = asset ? publicUrlFor(asset) : null;
    const logoUrl = uploaded ?? row.logoPath;
    if (!logoUrl) return [];
    const size = uploaded ? asset : row.logoPath ? STATIC_LOGO_SIZES[row.logoPath] : undefined;
    const client: PublicClient = {
      id: row.id,
      name: row.name,
      industry: row.industry,
      url: row.url,
      logoUrl,
      logoWidth: size?.width ?? null,
      logoHeight: size?.height ?? null,
      logoStyle: row.logoStyle,
      wallHeight: row.wallHeight,
      marqueeHeight: row.marqueeHeight,
    };
    return [{ client, row }];
  });

  const cards = loaded.map((d) => d.card);
  const featured = cards.filter((c) => c.isFeatured);
  const newest = cards
    .filter((c) => !c.isFeatured)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));

  return {
    settings,
    portfolio,
    services: serviceRows.map(
      (row): PublicService => ({
        id: row.id,
        title: { en: row.title, ar: row.titleAr ?? "" },
        description: { en: row.description, ar: row.descriptionAr ?? "" },
      }),
    ),
    clients: {
      wall: publicClients.filter((c) => c.row.showInWall).map((c) => c.client),
      marquee: publicClients.filter((c) => c.row.showInMarquee).map((c) => c.client),
    },
    featuredDownloads: [...featured, ...newest].slice(0, FEATURED_DOWNLOADS),
    hasDownloads: cards.length > 0,
    hero: await queryHero(),
    grade: await queryGrade(),
    about: (await slotPictures(["about"]))[0] ?? null,
  };
}

async function queryDownloadsIndex(): Promise<DownloadsIndex> {
  const settings = await getSiteSettings();
  const items = (await queryDownloads(settings.general.showDownloadCounts)).map((d) => d.card);
  const used = items.map((i) => ({ categoryId: i.category?.id ?? null }));
  return { categories: usedCategories(await categoryRows("download"), used), items };
}

async function queryDownloadBySlug(slug: string): Promise<PublicDownloadDetail | null> {
  const settings = await getSiteSettings();
  const [found] = await queryDownloads(settings.general.showDownloadCounts, slug);
  if (!found) return null;
  const shots = await getDb()
    .select({ asset: mediaAssets })
    .from(downloadScreenshots)
    .innerJoin(mediaAssets, eq(mediaAssets.id, downloadScreenshots.assetId))
    .where(eq(downloadScreenshots.downloadId, found.row.id))
    .orderBy(asc(downloadScreenshots.sortOrder));
  return {
    ...found.card,
    description: found.row.description,
    docsUrl: found.row.docsUrl,
    githubUrl: found.row.githubUrl,
    screenshots: shots.flatMap((s) => toImage(s.asset) ?? []),
    versions: found.versions,
  };
}

async function querySlugs(): Promise<DownloadSlug[]> {
  return (await queryDownloads(false)).map(({ card }) => ({
    slug: card.slug,
    updatedAt: card.updatedAt,
  }));
}

export function defaultHomeContent(): HomeContent {
  const items = DEFAULT_PORTFOLIO_ITEMS.map(
    (item): PublicPortfolioItem => ({
      id: item.slug,
      slug: item.slug,
      title: item.title,
      description: null,
      mediaType: item.mediaType,
      media: null,
      cover: null,
      externalUrl: item.externalUrl,
      metaLine: item.metaLine,
      badge: item.badge,
      tags: item.tags,
      palette: item.palette,
      categoryId: item.categorySlug,
      isFeatured: item.isFeatured,
      rating: null,
    }),
  ).sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured));
  const defaultClients = DEFAULT_CLIENTS.map((c) => {
    const size = STATIC_LOGO_SIZES[c.logoPath];
    const client: PublicClient = {
      id: slugify(c.name),
      name: c.name,
      industry: c.industry,
      url: c.url,
      logoUrl: c.logoPath,
      logoWidth: size?.width ?? null,
      logoHeight: size?.height ?? null,
      logoStyle: "mono",
      wallHeight: c.wallHeight,
      marqueeHeight: c.marqueeHeight,
    };
    return { client, row: c };
  });
  return {
    settings: DEFAULT_SETTINGS,
    portfolio: {
      categories: DEFAULT_PORTFOLIO_CATEGORIES.map((c) => ({
        id: c.slug,
        slug: c.slug,
        name: c.name,
        nameAr: null,
        description: null,
      })),
      items,
    },
    services: DEFAULT_SERVICES.map((s) => ({
      id: slugify(s.title),
      title: { en: s.title, ar: s.titleAr ?? "" },
      description: { en: s.description, ar: s.descriptionAr ?? "" },
    })),
    clients: {
      wall: defaultClients.filter((c) => c.row.showInWall).map((c) => c.client),
      marquee: defaultClients.filter((c) => c.row.showInMarquee).map((c) => c.client),
    },
    featuredDownloads: [],
    hasDownloads: false,
    hero: DEFAULT_HERO,
    grade: null,
    about: null,
  };
}

const failing = new Set<string>();

/** See the policy at the top. An outage is logged once until the query recovers. */
async function orDefault<T>(name: string, run: () => Promise<T>, fallback: () => T): Promise<T> {
  if (!isDbConfigured()) return fallback();
  try {
    const result = await run();
    failing.delete(name);
    return result;
  } catch (error) {
    // Next signals redirects and dynamic rendering by throwing.
    if (typeof (error as { digest?: unknown }).digest === "string") throw error;
    const building = process.env.NEXT_PHASE === "phase-production-build";
    if (!failing.has(name)) {
      failing.add(name);
      const outcome = building ? "using built-in content" : "not replaced with built-in content";
      console.error(`[content] ${name} failed, ${outcome}:`, describeError(error));
    }
    if (!building) throw error;
    return fallback();
  }
}

// An entry that is stale by age is returned once more while it refreshes, during a build too, and
// a build cannot tell which entries a change has outdated. So each build caches under keys of its
// own. It still goes through the cache: that is what tags the built page for `revalidateTag`.
const BUILD_KEY = randomUUID();

// A throwing query is not cached, so an outage never overwrites a good cache entry.
const cached = <A extends unknown[], T>(name: string, query: (...args: A) => Promise<T>) =>
  unstable_cache(query, ["content", name, ...buildKey()], {
    tags: [CONTENT_TAG],
    revalidate: REVALIDATE_SECONDS,
  });

const buildKey = () =>
  process.env.NEXT_PHASE === "phase-production-build" ? [BUILD_KEY] : [];

const emptyIndex = (): DownloadsIndex => ({ categories: [], items: [] });
const defaultSettings = (): SiteSettings => DEFAULT_SETTINGS;
const isSlug = (slug: string) => slug.length <= 80 && SLUG_PATTERN.test(slug);

// Uncached: for tests and scripts.
export const getHomeContent = () => orDefault("home", queryHomeContent, defaultHomeContent);
export const getPublicSettings = () => orDefault("settings", getSiteSettings, defaultSettings);
export const getDownloadsIndex = () => orDefault("downloads", queryDownloadsIndex, emptyIndex);
export const getDownloadBySlug = async (slug: string) =>
  isSlug(slug) ? orDefault("download", () => queryDownloadBySlug(slug), () => null) : null;
export const getPublishedDownloadSlugs = () => orDefault("slugs", querySlugs, () => []);

// Cached and tagged "content": what pages should call.
export const getCachedHomeContent = () =>
  orDefault("home", cached("home", queryHomeContent), defaultHomeContent);
export const getCachedPublicSettings = () =>
  orDefault("settings", cached("settings", getSiteSettings), defaultSettings);
export const getCachedDownloadsIndex = () =>
  orDefault("downloads", cached("downloads", queryDownloadsIndex), emptyIndex);
export const getCachedPublishedDownloadSlugs = () =>
  orDefault("slugs", cached("slugs", querySlugs), () => []);
export async function getCachedDownloadBySlug(slug: string) {
  if (!isSlug(slug)) return null;
  // Anyone can ask for any address: only listed ones may cost a query and a cache entry.
  const listed = await getCachedPublishedDownloadSlugs();
  if (!listed.some((d) => d.slug === slug)) return null;
  return orDefault("download", () => cached("download", queryDownloadBySlug)(slug), () => null);
}
