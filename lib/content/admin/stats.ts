import "server-only";
import { desc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import {
  categories,
  clients,
  downloadEvents,
  downloadFiles,
  downloads,
  downloadVersions,
  mediaAssets,
  portfolioItems,
  services,
} from "@/lib/db/schema";
import type { PublicState, StatsOverview } from "../types";
import { downloadPublicState, publicState } from "../visibility";
import { withUsage } from "./assets";
import { categoriesById, referenced } from "./common";

const DAYS = 30;
const RECENT = 8;

const count = sql<number>`count(*)::int`;
const bytes = sql<number>`coalesce(sum(${mediaAssets.sizeBytes}), 0)::float8`;

/** UTC dates, oldest first, ending today. */
function lastDays(now: Date): string[] {
  return Array.from({ length: DAYS }, (_, i) =>
    new Date(now.getTime() - (DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10),
  );
}

/** What visitors get of every cut and download, by the same rule the lists report. */
async function publicStates() {
  const db = getDb();
  const items = await db
    .select({ id: portfolioItems.id, status: portfolioItems.status, categoryId: portfolioItems.categoryId })
    .from(portfolioItems);
  const dls = await db
    .select({ id: downloads.id, status: downloads.status, categoryId: downloads.categoryId })
    .from(downloads);
  const withFile = await db
    .selectDistinct({ id: downloadVersions.downloadId })
    .from(downloadVersions)
    .innerJoin(downloadFiles, eq(downloadFiles.versionId, downloadVersions.id))
    .innerJoin(mediaAssets, eq(mediaAssets.id, downloadFiles.assetId))
    .where(eq(mediaAssets.status, "ready"));
  const ready = new Set(withFile.map((r) => r.id));
  const cats = await categoriesById(
    db,
    [...items, ...dls].map((r) => r.categoryId),
  );
  const category = (id: string | null) => (id ? (cats.get(id) ?? null) : null);
  const states = new Map<string, PublicState>([
    ...items.map((i) => [i.id, publicState(i.status, category(i.categoryId))] as const),
    ...dls.map(
      (d) => [d.id, downloadPublicState(d.status, category(d.categoryId), ready.has(d.id))] as const,
    ),
  ]);
  return { states, portfolioIds: items.map((i) => i.id), downloadIds: dls.map((d) => d.id) };
}

export async function getStatsOverview(now = new Date()): Promise<StatsOverview> {
  const db = getDb();

  const [items] = await db
    .select({
      total: count,
      published: sql<number>`(count(*) filter (where ${portfolioItems.status} = 'published'))::int`,
      videos: sql<number>`(count(*) filter (where ${portfolioItems.mediaType} = 'video'))::int`,
      images: sql<number>`(count(*) filter (where ${portfolioItems.mediaType} = 'image'))::int`,
      links: sql<number>`(count(*) filter (where ${portfolioItems.mediaType} = 'link'))::int`,
      // Same rule as `hasPreview`.
      withoutPreview: sql<number>`(count(*) filter (where not (
        exists (select 1 from media_assets c
                where c.id = portfolio_items.cover_asset_id and c.status = 'ready')
        or (portfolio_items.media_type = 'image' and exists (
              select 1 from media_assets m
              where m.id = portfolio_items.media_asset_id and m.status = 'ready'))
      )))::int`,
    })
    .from(portfolioItems);
  const [dl] = await db
    .select({
      total: count,
      published: sql<number>`(count(*) filter (where ${downloads.status} = 'published'))::int`,
      downloadCount: sql<number>`coalesce(sum(${downloads.downloadCount}), 0)::float8`,
    })
    .from(downloads);
  const { states, portfolioIds, downloadIds } = await publicStates();
  const live = (ids: string[]) => ids.filter((id) => states.get(id) === "live").length;
  const scopes = await db
    .select({ scope: categories.scope, count })
    .from(categories)
    .groupBy(categories.scope);
  const scopeCount = (scope: string) => scopes.find((s) => s.scope === scope)?.count ?? 0;

  const groups = await db
    .select({
      status: mediaAssets.status,
      bucket: mediaAssets.bucket,
      kind: mediaAssets.kind,
      used: sql<boolean>`${referenced}`.as("used"),
      count,
      bytes,
    })
    .from(mediaAssets)
    .groupBy(mediaAssets.status, mediaAssets.bucket, mediaAssets.kind, sql`used`);
  const ready = groups.filter((g) => g.status === "ready");
  const sum = (list: typeof groups, field: "count" | "bytes") =>
    list.reduce((total, g) => total + g[field], 0);
  const byKind = [...new Set(ready.map((g) => g.kind))].sort().map((kind) => {
    const own = ready.filter((g) => g.kind === kind);
    return { kind, count: sum(own, "count"), bytes: sum(own, "bytes") };
  });
  const unused = ready.filter((g) => !g.used);

  const day = sql<string>`to_char(${downloadEvents.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
  const days = lastDays(now);
  const events = await db
    .select({ date: day.as("day"), count })
    .from(downloadEvents)
    .where(gt(downloadEvents.createdAt, sql`${`${days[0]}T00:00:00Z`}::timestamptz`))
    .groupBy(sql`day`);
  const byDay = days.map((date) => ({
    date,
    count: events.find((e) => e.date === date)?.count ?? 0,
  }));

  const top = await db
    .select({
      id: downloads.id,
      slug: downloads.slug,
      title: downloads.title,
      downloadCount: downloads.downloadCount,
    })
    .from(downloads)
    .where(gt(downloads.downloadCount, 0))
    .orderBy(desc(downloads.downloadCount), downloads.title)
    .limit(5);

  const uploads = await db
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.status, "ready"))
    .orderBy(desc(mediaAssets.createdAt))
    .limit(RECENT);

  const recent = async (type: "portfolio" | "download") => {
    const table = type === "portfolio" ? portfolioItems : downloads;
    const rows = await db
      .select({
        id: table.id,
        title: table.title,
        status: table.status,
        updatedAt: table.updatedAt,
      })
      .from(table)
      .orderBy(desc(table.updatedAt))
      .limit(RECENT);
    const base = type === "portfolio" ? "/admin/portfolio" : "/admin/downloads";
    return rows.map((row) => ({
      type,
      ...row,
      publicState: states.get(row.id) ?? "draft",
      updatedAt: row.updatedAt.toISOString(),
      adminPath: `${base}/${row.id}`,
    }));
  };
  const recentContent = [...(await recent("portfolio")), ...(await recent("download"))]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, RECENT);

  return {
    counts: {
      portfolioTotal: items?.total ?? 0,
      portfolioPublished: items?.published ?? 0,
      portfolioDrafts: (items?.total ?? 0) - (items?.published ?? 0),
      portfolioLive: live(portfolioIds),
      portfolioWithoutPreview: items?.withoutPreview ?? 0,
      videos: items?.videos ?? 0,
      images: items?.images ?? 0,
      links: items?.links ?? 0,
      downloadsTotal: dl?.total ?? 0,
      downloadsPublished: dl?.published ?? 0,
      downloadsLive: live(downloadIds),
      downloadsWithoutFiles: downloadIds.filter((id) => states.get(id) === "no_files").length,
      portfolioCategories: scopeCount("portfolio"),
      downloadCategories: scopeCount("download"),
      services: await db.$count(services),
      clients: await db.$count(clients),
      files: sum(ready, "count"),
    },
    storage: {
      totalBytes: sum(ready, "bytes"),
      publicBytes: sum(
        ready.filter((g) => g.bucket === "public"),
        "bytes",
      ),
      privateBytes: sum(
        ready.filter((g) => g.bucket === "private"),
        "bytes",
      ),
      byKind,
      unusedCount: sum(unused, "count"),
      unusedBytes: sum(unused, "bytes"),
      pendingCount: sum(
        groups.filter((g) => g.status === "pending"),
        "count",
      ),
      deletingCount: sum(
        groups.filter((g) => g.status === "deleting"),
        "count",
      ),
    },
    downloads: {
      total: dl?.downloadCount ?? 0,
      last30Days: byDay.reduce((total, d) => total + d.count, 0),
      byDay,
      top,
    },
    recentUploads: await withUsage(uploads),
    recentContent,
  };
}
