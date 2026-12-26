// Content services against a throwaway database and the local S3 server.
import { randomBytes } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { CreateBucketCommand, DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { eq, sql, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { NextRequest } from "next/server";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as contact } from "@/app/api/contact/route";
import { GET as reviewsGet, POST as reviewsPost } from "@/app/api/cuts/[slug]/reviews/route";
import { GET as fileRoute, HEAD as fileHead } from "@/app/api/downloads/file/[fileId]/route";
import * as assetsSvc from "@/lib/content/admin/assets";
import * as categoriesSvc from "@/lib/content/admin/categories";
import * as clientsSvc from "@/lib/content/admin/clients";
import * as downloadsSvc from "@/lib/content/admin/downloads";
import { brokenFilesMarker, HOUSEKEEPING_KEY, runHousekeeping } from "@/lib/content/admin/housekeeping";
import * as portfolioSvc from "@/lib/content/admin/portfolio";
import * as reviewsSvc from "@/lib/content/admin/reviews";
import * as servicesSvc from "@/lib/content/admin/services";
import * as siteMediaSvc from "@/lib/content/admin/site-media";
import { getStatsOverview } from "@/lib/content/admin/stats";
import { DEFAULT_SETTINGS } from "@/lib/content/defaults";
import {
  defaultHomeContent,
  getCachedDownloadBySlug,
  getCachedDownloadsIndex,
  getCachedHomeContent,
  getCachedPublicSettings,
  getCachedPublishedDownloadSlugs,
  getDownloadBySlug,
  getDownloadsIndex,
  getHomeContent,
  getPublicSettings,
  getPublishedDownloadSlugs,
} from "@/lib/content/public";
import { rateLimitSubject, takeRateLimit } from "@/lib/content/rate-limit";
import { SETTINGS_KEYS, type SettingsKey } from "@/lib/content/schemas";
import { getSiteSettings, getSiteSettingsWithVersions, updateSetting } from "@/lib/content/settings";
import { closeDb, getDb } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import * as schema from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { getStorageEnv } from "@/lib/env";
import { markAssetsDeleting, purgeDeletingAssets } from "@/lib/storage/assets";
import { getStorage } from "@/lib/storage/client";
import type { UploadPurpose } from "@/lib/storage/file-rules";
import { completeUpload, createUpload } from "@/lib/storage/uploads";

// Outside a Next server there is no data cache: pass through, and record what would be cached.
const cacheCalls = vi.hoisted(() => [] as unknown[][]);
vi.mock("next/cache", () => ({
  revalidateTag: () => {},
  unstable_cache:
    (query: (...args: unknown[]) => unknown, keys: string[]) =>
    (...args: unknown[]) => {
      cacheCalls.push([keys[1], ...args]);
      return query(...args);
    },
}));

const baseUrl = process.env.DATABASE_URL;
const storageEnv = getStorageEnv();
const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
const enabled = Boolean(
  baseUrl && storageEnv && isLocal(baseUrl) && isLocal(storageEnv.endpoint),
);

const admin = enabled ? postgres(baseUrl as string, { max: 1, onnotice: () => {} }) : null;
const databaseUrl = (name: string) => {
  const url = new URL(baseUrl as string);
  url.pathname = `/${name}`;
  return url.toString();
};
const newDatabase = async () => {
  const name = `ka_ct_${randomBytes(4).toString("hex")}`;
  await admin!.unsafe(`CREATE DATABASE ${name}`);
  return name;
};
// Forcing fails on an autovacuum worker this role may not signal; a plain drop cancels it itself.
const dropDatabase = (name: string) =>
  admin!
    .unsafe(`DROP DATABASE ${name}`)
    .catch(() => admin!.unsafe(`DROP DATABASE ${name} WITH (FORCE)`));

afterAll(async () => {
  await admin?.end();
});

const SIGNATURES = {
  png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  mp4: [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d],
};

/** A finished upload of `purpose`, with its storage location. */
async function upload(purpose: UploadPurpose, filename?: string, size = 64) {
  const video = purpose === "portfolio-video";
  const name =
    filename ?? (purpose === "download-file" ? "tool.zip" : video ? "clip.mp4" : "shot.png");
  const body = randomBytes(size);
  if (purpose !== "download-file") body.set(video ? SIGNATURES.mp4 : SIGNATURES.png);
  const created = await createUpload({ purpose, filename: name, contentType: "", size });
  if (created.upload.mode !== "single") throw new Error("expected single");
  const put = await fetch(created.upload.url, {
    method: "PUT",
    headers: created.upload.headers,
    body: new Uint8Array(body),
  });
  expect(put.status).toBe(200);
  const { asset } = await completeUpload(created.asset.id, {
    width: 40,
    height: 30,
    blurDataUrl: "data:image/png;base64,AAAA",
  });
  const row = (await assetRow(asset.id))!;
  const bucket = row.bucket === "public" ? storageEnv!.publicBucket : storageEnv!.privateBucket;
  return { id: asset.id, bucket, key: row.storageKey };
}

type Stored = Awaited<ReturnType<typeof upload>>;

const assetRow = async (id: string) =>
  (await getDb().select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)))[0];

async function objectExists({ bucket, key }: { bucket: string; key: string }) {
  try {
    await getStorage().s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (error) {
    if ((error as Error).name === "NotFound") return false;
    throw error;
  }
}

async function expectGone(...files: Stored[]) {
  for (const file of files) {
    expect(await assetRow(file.id)).toBeUndefined();
    expect(await objectExists(file)).toBe(false);
  }
}

async function expectKept(...files: Stored[]) {
  for (const file of files) {
    expect((await assetRow(file.id))?.status).toBe("ready");
    expect(await objectExists(file)).toBe(true);
  }
}

const backdate = (id: string, hours: number) =>
  getDb()
    .update(schema.mediaAssets)
    .set({ createdAt: sql`now() - make_interval(hours => ${hours})` })
    .where(eq(schema.mediaAssets.id, id));

const ageAllUploads = () =>
  getDb().update(schema.mediaAssets).set({ updatedAt: sql`now() - interval '2 hours'` });

const rejection = (status: number, code: string) => expect.objectContaining({ status, code });

const releaseSlot = () =>
  getDb().delete(schema.siteSettings).where(eq(schema.siteSettings.key, HOUSEKEEPING_KEY));

describe.skipIf(!enabled)("content migration", () => {
  it("keeps every seeded row when upgrading from the first migration", async () => {
    const database = await newDatabase();
    const url = databaseUrl(database);
    const folder = await mkdtemp(path.join(tmpdir(), "ka-migrations-"));
    const sqlClient = postgres(url, { max: 1, onnotice: () => {} });
    try {
      await mkdir(path.join(folder, "meta"));
      await cp("drizzle/0000_init.sql", path.join(folder, "0000_init.sql"));
      const journal = JSON.parse(await readFile("drizzle/meta/_journal.json", "utf8"));
      journal.entries = journal.entries.slice(0, 1);
      await writeFile(path.join(folder, "meta/_journal.json"), JSON.stringify(journal));
      await migrate(drizzle(sqlClient), { migrationsFolder: folder });

      await sqlClient.unsafe(`
        insert into categories (scope, slug, name) values ('portfolio','a','A'), ('download','b','B');
        insert into portfolio_items (slug, title) values ('one','One'), ('two','Two');
        insert into services (title, description) values ('S','D');
        insert into clients (name, logo_path) values ('C','/assets/logos/wans.png');
        insert into downloads (slug, title) values ('d','D');
        insert into site_settings (key, value) values ('_seeded','{}'), ('general','{}');
        with logo as (
          insert into media_assets (bucket, storage_key, purpose, kind, original_name, mime_type, ext, size_bytes)
          values ('public','k','client-logo','image','l.png','image/png','png',1) returning id
        )
        insert into clients (name, logo_asset_id) select 'Uploaded', id from logo;
      `);
      const tables = [
        "categories",
        "portfolio_items",
        "services",
        "clients",
        "downloads",
        "site_settings",
      ];
      const counts = () =>
        Promise.all(
          tables.map(async (t) => (await sqlClient.unsafe(`select count(*)::int n from ${t}`))[0]!.n),
        );
      const before = await counts();

      await runMigrations(url);
      expect(await counts()).toEqual(before);
      const [column] = await sqlClient`select name_ar from categories limit 1`;
      expect(column).toEqual({ name_ar: null });
      // An uploaded logo keeps its own colours; a built-in one is matched, which leaves it as it was.
      expect(await sqlClient`select name, logo_style from clients order by name`).toEqual([
        { name: "C", logo_style: "mono" },
        { name: "Uploaded", logo_style: "original" },
      ]);
      // A client added afterwards is matched unless the owner says otherwise.
      const [added] = await sqlClient`insert into clients (name) values ('New') returning logo_style`;
      expect(added).toEqual({ logo_style: "mono" });
    } finally {
      await sqlClient.end();
      await rm(folder, { recursive: true, force: true });
      await dropDatabase(database);
    }
  });
});

describe.skipIf(!enabled)("content services", () => {
  let database = "";

  beforeAll(async () => {
    database = await newDatabase();
    vi.stubEnv("DATABASE_URL", databaseUrl(database));
    vi.stubEnv("R2_KEY_PREFIX", database);
    vi.stubEnv("TRUST_PROXY_HEADERS", "1");
    await runMigrations(databaseUrl(database));
    for (const Bucket of [storageEnv!.publicBucket, storageEnv!.privateBucket]) {
      try {
        await getStorage().s3.send(new CreateBucketCommand({ Bucket }));
      } catch (error) {
        if (!/BucketAlready/.test((error as Error).name)) throw error;
      }
    }
    await seed();
  });

  afterAll(async () => {
    const assets = await getDb().select().from(schema.mediaAssets);
    await getDb().delete(schema.downloads);
    await markAssetsDeleting(
      getDb(),
      assets.map((a) => a.id),
    );
    await purgeDeletingAssets(1000);
    await closeDb();
    await dropDatabase(database);
    vi.unstubAllEnvs();
  });

  describe("public home content", () => {
    it("serves the seeded site like the built-in defaults", async () => {
      const home = await getHomeContent();
      const fallback = defaultHomeContent();
      expect(home.portfolio.items.map((i) => i.slug)).toEqual(
        fallback.portfolio.items.map((i) => i.slug),
      );
      expect(home.portfolio.categories.map((c) => c.slug)).toEqual(
        fallback.portfolio.categories.map((c) => c.slug),
      );
      expect(home.services.map(({ title, description }) => ({ title, description }))).toEqual(
        fallback.services.map(({ title, description }) => ({ title, description })),
      );
      const logos = (list: typeof home.clients.wall) => list.map((client) => ({ ...client, id: undefined }));
      expect(logos(home.clients.wall)).toEqual(logos(fallback.clients.wall));
      expect(logos(home.clients.marquee)).toEqual(logos(fallback.clients.marquee));
      expect(home.settings).toEqual(DEFAULT_SETTINGS);
      expect(home.featuredDownloads).toEqual([]);
      expect(home.hasDownloads).toBe(false);
    });
  });

  describe("categories", () => {
    it("creates, updates, reorders and deletes", async () => {
      const a = await categoriesSvc.createCategory({ scope: "portfolio", name: "Weddings" });
      const b = await categoriesSvc.createCategory({ scope: "portfolio", name: "Weddings!" });
      expect([a.slug, b.slug]).toEqual(["weddings", "weddings-2"]);
      expect(b.sortOrder).toBe(a.sortOrder + 1);
      // The same slug is free in the other scope.
      const d = await categoriesSvc.createCategory({ scope: "download", name: "Weddings" });
      expect(d.slug).toBe("weddings");
      await expect(
        categoriesSvc.createCategory({ scope: "portfolio", name: "x", slug: "weddings" }),
      ).rejects.toEqual(rejection(409, "slug_taken"));
      await expect(categoriesSvc.updateCategory(b.id, { slug: "weddings" })).rejects.toEqual(
        rejection(409, "slug_taken"),
      );
      expect(await categoriesSvc.updateCategory(b.id, { nameAr: "أفراح" })).toMatchObject({
        nameAr: "أفراح",
        slug: "weddings-2",
      });

      await categoriesSvc.reorderCategories("portfolio", [b.id, a.id]);
      const listed = await categoriesSvc.listCategories("portfolio");
      expect(listed.map((c) => c.slug).slice(-2)).toEqual(["weddings-2", "weddings"]);
      await expect(categoriesSvc.reorderCategories("portfolio", [d.id])).rejects.toEqual(
        rejection(400, "validation_error"),
      );

      const item = await portfolioSvc.createPortfolioItem({
        title: "Wedding",
        mediaType: "link",
        categoryId: a.id,
      });
      expect((await categoriesSvc.listCategories("portfolio")).find((c) => c.id === a.id)).toEqual(
        expect.objectContaining({ itemCount: 1, publishedCount: 0 }),
      );
      expect(await categoriesSvc.deleteCategory(a.id)).toEqual({
        affectedItems: 1,
        unpublishedItems: 0,
      });
      expect((await portfolioSvc.getPortfolioItem(item.id)).categoryId).toBeNull();
      await portfolioSvc.deletePortfolioItem(item.id);
      await categoriesSvc.deleteCategory(b.id);
      await categoriesSvc.deleteCategory(d.id);
    });

    it("refuses a category of the other scope", async () => {
      const [downloadCategory] = await categoriesSvc.listCategories("download");
      await expect(
        portfolioSvc.createPortfolioItem({
          title: "x",
          mediaType: "link",
          categoryId: downloadCategory!.id,
        }),
      ).rejects.toEqual(rejection(422, "category_scope_mismatch"));
    });
  });

  describe("category names", () => {
    // Later tests count categories.
    afterAll(async () => {
      await getDb()
        .delete(schema.categories)
        .where(inArray(schema.categories.name, ["Twin Reels", "Held Name", "Other Name", "OTHER  name", "Old Pair", "Rush"]));
    });
    const create = (scope: "portfolio" | "download", name: string) =>
      categoriesSvc.createCategory({ scope, name });
    const refused = { status: 400, code: "validation_error" };
    const onName = { fields: { name: ["Another category already has this name."] } };

    it("refuses a second category of the same name in one scope", async () => {
      await create("portfolio", "Twin Reels");
      for (const name of ["Twin Reels", "  twin   REELS "]) {
        await expect(create("portfolio", name)).rejects.toMatchObject({ ...refused, options: onName });
      }
      await expect(create("download", "Twin Reels")).resolves.toMatchObject({ scope: "download" });
    });

    it("refuses renaming to a name another one has, and allows its own", async () => {
      await create("portfolio", "Held Name");
      const other = await create("portfolio", "Other Name");
      await expect(categoriesSvc.updateCategory(other.id, { name: "held name " })).rejects.toMatchObject(refused);
      await expect(categoriesSvc.updateCategory(other.id, { name: "OTHER  name" })).resolves.toBeDefined();
    });

    it("leaves an existing pair of duplicates editable", async () => {
      const [first] = await getDb()
        .insert(schema.categories)
        .values([
          { scope: "portfolio", name: "Old Pair", slug: "old-pair" },
          { scope: "portfolio", name: "Old Pair", slug: "old-pair-2" },
        ])
        .returning();
      await expect(
        categoriesSvc.updateCategory(first!.id, { name: "Old Pair", isVisible: false }),
      ).resolves.toMatchObject({ isVisible: false });
    });

    it("lets only one of two simultaneous creates through", async () => {
      const results = await Promise.allSettled([1, 2, 3].map(() => create("portfolio", "Rush")));
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    });
  });

  describe("asset claims", () => {
    const image = (assetId: string) =>
      portfolioSvc.createPortfolioItem({ title: "c", mediaType: "image", mediaAssetId: assetId });

    it("requires a ready, unused file of the right purpose", async () => {
      const cover = await upload("cover");
      await expect(image(cover.id)).rejects.toEqual(rejection(422, "invalid_asset"));
      await expect(image("4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11")).rejects.toEqual(
        rejection(422, "invalid_asset"),
      );
      const pending = await createUpload({
        purpose: "portfolio-image",
        filename: "a.png",
        contentType: "",
        size: 10,
      });
      await expect(image(pending.asset.id)).rejects.toEqual(rejection(422, "invalid_asset"));

      const shot = await upload("portfolio-image");
      const first = await image(shot.id);
      await expect(image(shot.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      // Saving an item again with the file it already holds is fine.
      await expect(
        portfolioSvc.updatePortfolioItem(first.id, { mediaAssetId: shot.id, title: "again" }),
      ).resolves.toMatchObject({ title: "again" });
      await portfolioSvc.deletePortfolioItem(first.id);
      await expectGone(shot);
    });

    it("lets exactly one of two simultaneous claims win", async () => {
      for (let round = 0; round < 3; round++) {
        const cover = await upload("cover");
        const results = await Promise.allSettled([
          portfolioSvc.createPortfolioItem({ title: "a", mediaType: "link", coverAssetId: cover.id }),
          downloadsSvc.createDownload({ title: "b", coverAssetId: cover.id }),
        ]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
        expect(lost.reason).toEqual(rejection(409, "asset_in_use"));
        const won = results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<{
          id: string;
        }>;
        await portfolioSvc.deletePortfolioItem(won.value.id).catch(() => {});
        await downloadsSvc.deleteDownload(won.value.id).catch(() => {});
        await expectGone(cover);
      }
    });
  });

  describe("portfolio", () => {
    it("publishes only what is complete", async () => {
      await expect(
        portfolioSvc.createPortfolioItem({ title: "v", mediaType: "video", status: "published" }),
      ).rejects.toEqual(rejection(422, "not_publishable"));
      const item = await portfolioSvc.createPortfolioItem({ title: "l", mediaType: "link" });
      expect(item).toMatchObject({ status: "draft", publishedAt: null });
      await expect(
        portfolioSvc.updatePortfolioItem(item.id, { status: "published" }),
      ).rejects.toMatchObject({ options: { details: { reasons: ["Add the link."] } } });
      const live = await portfolioSvc.updatePortfolioItem(item.id, {
        status: "published",
        externalUrl: "https://example.com",
      });
      expect(live.publishedAt).not.toBeNull();
      await expect(
        portfolioSvc.updatePortfolioItem(item.id, { externalUrl: null }),
      ).rejects.toEqual(rejection(422, "not_publishable"));
      const hidden = await portfolioSvc.updatePortfolioItem(item.id, { status: "draft" });
      const again = await portfolioSvc.updatePortfolioItem(item.id, { status: "published" });
      expect([hidden.publishedAt, again.publishedAt]).toEqual([live.publishedAt, live.publishedAt]);
      await portfolioSvc.deletePortfolioItem(item.id);
    });

    it("puts new items first and gives them unique slugs", async () => {
      const a = await portfolioSvc.createPortfolioItem({ title: "Same", mediaType: "link" });
      const b = await portfolioSvc.createPortfolioItem({ title: "Same", mediaType: "link" });
      const c = await portfolioSvc.createPortfolioItem({ title: "مونتاج", mediaType: "link" });
      expect([a.slug, b.slug]).toEqual(["same", "same-2"]);
      expect(c.slug).toMatch(/^item-[0-9a-f]{8}$/);
      const list = await portfolioSvc.listPortfolio({});
      expect(list.slice(0, 3).map((i) => i.id)).toEqual([c.id, b.id, a.id]);
      const parallel = await Promise.all(
        [0, 1, 2].map(() => portfolioSvc.createPortfolioItem({ title: "Race", mediaType: "link" })),
      );
      expect(new Set(parallel.map((i) => i.slug)).size).toBe(3);
      await expect(
        portfolioSvc.createPortfolioItem({ title: "x", mediaType: "link", slug: "same" }),
      ).rejects.toEqual(rejection(409, "slug_taken"));
      await portfolioSvc.bulkPortfolio({
        ids: [a, b, c, ...parallel].map((i) => i.id),
        action: "delete",
      });
    });

    it("reorders the whole list or a subset of it", async () => {
      const ids = async () => (await portfolioSvc.listPortfolio({})).map((i) => i.id);
      const before = await ids();
      const reversed = [...before].reverse();
      await portfolioSvc.reorderPortfolio(reversed);
      expect(await ids()).toEqual(reversed);

      const [first, , third] = reversed as [string, string, string];
      const updatedAt = (await portfolioSvc.getPortfolioItem(first)).updatedAt;
      await portfolioSvc.reorderPortfolio([third, first]);
      const expected = [...reversed];
      expected[0] = third;
      expected[2] = first;
      expect(await ids()).toEqual(expected);
      expect((await portfolioSvc.listPortfolio({})).map((i) => i.sortOrder)).toEqual(
        expected.map((_, i) => i),
      );
      expect((await portfolioSvc.getPortfolioItem(first)).updatedAt).toBe(updatedAt);
      await expect(
        portfolioSvc.reorderPortfolio(["4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11"]),
      ).rejects.toEqual(rejection(400, "validation_error"));
      await portfolioSvc.reorderPortfolio(before);
    });

    it("replaces and removes files without leaving orphans", async () => {
      const [video, cover, cover2, image] = [
        await upload("portfolio-video"),
        await upload("cover"),
        await upload("cover"),
        await upload("portfolio-image"),
      ];
      const item = await portfolioSvc.createPortfolioItem({
        title: "cut",
        mediaType: "video",
        mediaAssetId: video.id,
        coverAssetId: cover.id,
        status: "published",
      });
      const replaced = await portfolioSvc.updatePortfolioItem(item.id, { coverAssetId: cover2.id });
      expect(replaced.cover?.id).toBe(cover2.id);
      await expectGone(cover);
      await expectKept(video, cover2);

      const removed = await portfolioSvc.updatePortfolioItem(item.id, { coverAssetId: null });
      expect(removed).toMatchObject({ cover: null, hasPreview: false });
      await expectGone(cover2);
      // A preview image is never required: the published cut stays public without one.
      const shown = (await getHomeContent()).portfolio.items.find((i) => i.id === item.id);
      expect(shown).toMatchObject({ cover: null, media: { mimeType: "video/mp4" } });

      await portfolioSvc.updatePortfolioItem(item.id, { status: "draft" });
      const switched = await portfolioSvc.updatePortfolioItem(item.id, { mediaType: "image" });
      expect(switched.media).toBeNull();
      await expectGone(video);
      await portfolioSvc.updatePortfolioItem(item.id, { mediaAssetId: image.id });
      await portfolioSvc.deletePortfolioItem(item.id);
      await expectGone(image);
    });

    it("knows which cuts lack a preview image", async () => {
      const video = await upload("portfolio-video");
      const image = await upload("portfolio-image");
      const cover = await upload("cover");
      const withoutBefore = (await getStatsOverview()).counts.portfolioWithoutPreview;
      expect(withoutBefore).toBe(8);
      const v = await portfolioSvc.createPortfolioItem({
        title: "v",
        mediaType: "video",
        mediaAssetId: video.id,
      });
      const i = await portfolioSvc.createPortfolioItem({
        title: "i",
        mediaType: "image",
        mediaAssetId: image.id,
      });
      const l = await portfolioSvc.createPortfolioItem({
        title: "l",
        mediaType: "link",
        externalUrl: "https://example.com",
      });
      expect([v.hasPreview, i.hasPreview, l.hasPreview]).toEqual([false, true, false]);
      const missing = async () =>
        (await portfolioSvc.listPortfolio({ missing: "cover" })).map((x) => x.id);
      expect(await missing()).toEqual(expect.arrayContaining([v.id, l.id]));
      expect(await missing()).not.toContain(i.id);
      expect((await getStatsOverview()).counts.portfolioWithoutPreview).toBe(10);

      const covered = await portfolioSvc.updatePortfolioItem(l.id, { coverAssetId: cover.id });
      expect(covered.hasPreview).toBe(true);
      expect(await missing()).not.toContain(l.id);
      expect((await getStatsOverview()).counts.portfolioWithoutPreview).toBe(9);

      await portfolioSvc.bulkPortfolio({ ids: [i.id, l.id], action: "publish" });
      const home = await getHomeContent();
      const shown = (id: string) => home.portfolio.items.find((x) => x.id === id)!;
      expect(shown(i.id).cover).toEqual({
        url: shown(i.id).media!.url,
        width: 40,
        height: 30,
        blurDataUrl: "data:image/png;base64,AAAA",
      });
      expect(shown(l.id).cover).toMatchObject({ width: 40, blurDataUrl: expect.any(String) });
      await portfolioSvc.bulkPortfolio({ ids: [v.id, i.id, l.id], action: "delete" });
      await expectGone(video, image, cover);
    });

    it("applies bulk actions and reports what it skipped", async () => {
      const good = await portfolioSvc.createPortfolioItem({
        title: "good",
        mediaType: "link",
        externalUrl: "https://example.com",
      });
      const bad = await portfolioSvc.createPortfolioItem({ title: "bad", mediaType: "link" });
      const ghost = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
      const ids = [good.id, bad.id, ghost];
      expect(await portfolioSvc.bulkPortfolio({ ids, action: "publish" })).toEqual({
        updated: 1,
        skipped: [
          { id: ghost, reason: "not_found" },
          { id: bad.id, reason: "not_publishable" },
        ],
      });
      await portfolioSvc.bulkPortfolio({ ids: [good.id], action: "feature" });
      expect((await getHomeContent()).portfolio.items[1]).toMatchObject({ isFeatured: true });
      await portfolioSvc.bulkPortfolio({ ids: [good.id], action: "unfeature" });
      const [category] = await categoriesSvc.listCategories("portfolio");
      await portfolioSvc.bulkPortfolio({
        ids: [good.id],
        action: "set-category",
        categoryId: category!.id,
      });
      await portfolioSvc.bulkPortfolio({ ids: [good.id], action: "unpublish" });
      expect(await portfolioSvc.getPortfolioItem(good.id)).toMatchObject({
        categoryId: category!.id,
        status: "draft",
        isFeatured: false,
      });
      expect(await portfolioSvc.bulkPortfolio({ ids, action: "delete" })).toMatchObject({
        updated: 2,
      });
    });
  });

  describe("services and clients", () => {
    it("services: create, hide, reorder, delete", async () => {
      const added = await servicesSvc.createService({ title: "Drone", description: "Aerial" });
      const list = await servicesSvc.listServices();
      expect(list.at(-1)).toMatchObject({ id: added.id, isVisible: true });
      await servicesSvc.reorderServices([added.id, list[0]!.id]);
      expect((await servicesSvc.listServices())[0]!.id).toBe(added.id);
      await servicesSvc.reorderServices([list[0]!.id, added.id]);
      await servicesSvc.updateService(added.id, { isVisible: false, titleAr: "درون" });
      expect((await getHomeContent()).services.map((s) => s.id)).not.toContain(added.id);
      await servicesSvc.deleteService(added.id);
      await expect(servicesSvc.deleteService(added.id)).rejects.toEqual(rejection(404, "not_found"));
    });

    it("clients: logo upload, replacement and fallback to the static logo", async () => {
      const seeded = (await clientsSvc.listClients())[0]!;
      expect(seeded.logoUrl).toBe(seeded.logoPath);
      const [logo, logo2] = [await upload("client-logo"), await upload("client-logo")];
      const own = await clientsSvc.updateClient(seeded.id, { logoAssetId: logo.id });
      expect(own.logoUrl).toBe(own.logo!.url);
      const shown = async () =>
        (await getHomeContent()).clients.wall.find((c) => c.id === seeded.id)!;
      expect(await shown()).toMatchObject({ logoUrl: own.logoUrl, logoWidth: 40, logoHeight: 30 });

      await clientsSvc.updateClient(seeded.id, { logoAssetId: logo2.id });
      await expectGone(logo);
      const cleared = await clientsSvc.updateClient(seeded.id, { logoAssetId: null });
      expect(cleared.logoUrl).toBe(seeded.logoPath);
      await expectGone(logo2);
      expect(await shown()).toMatchObject({ logoWidth: 676, logoHeight: 681 });

      const logo3 = await upload("client-logo");
      const added = await clientsSvc.createClient({
        name: "New",
        logoAssetId: logo3.id,
        showInMarquee: false,
      });
      expect(added.logoStyle).toBe("mono");
      await clientsSvc.updateClient(added.id, { logoStyle: "original" });
      // A later edit that leaves the choice out keeps it.
      await clientsSvc.updateClient(added.id, { wallHeight: 40 });
      const drawn = (await getHomeContent()).clients.wall;
      expect(drawn.find((c) => c.id === added.id)!.logoStyle).toBe("original");
      expect(drawn.find((c) => c.id === seeded.id)!.logoStyle).toBe("mono");
      await clientsSvc.reorderClients([added.id, seeded.id]);
      expect((await clientsSvc.listClients())[0]!.id).toBe(added.id);
      await clientsSvc.reorderClients([seeded.id, added.id]);
      const bare = await clientsSvc.createClient({ name: "No logo" });
      const wall = (await getHomeContent()).clients.wall.map((c) => c.id);
      expect(wall).toContain(added.id);
      expect(wall).not.toContain(bare.id);
      await clientsSvc.deleteClient(added.id);
      await clientsSvc.deleteClient(bare.id);
      await expectGone(logo3);
    });
  });

  describe("downloads", () => {
    const file = () => upload("download-file");

    it("keeps one current version and one primary file", async () => {
      const download = await downloadsSvc.createDownload({ title: "LUT Pack" });
      expect(download).toMatchObject({ slug: "lut-pack", currentVersion: null, versions: [] });
      await expect(
        downloadsSvc.createDownload({ title: "x", status: "published" }),
      ).rejects.toEqual(rejection(422, "not_publishable"));
      let detail = await downloadsSvc.createVersion(download.id, {
        version: "1.0",
        releasedAt: new Date("2026-01-01"),
      });
      const v1 = detail.versions[0]!;
      expect(v1.isCurrent).toBe(true);
      await expect(
        downloadsSvc.updateDownload(download.id, { status: "published" }),
      ).rejects.toEqual(rejection(422, "not_publishable"));
      await expect(
        downloadsSvc.createVersion(download.id, { version: "1.0" }),
      ).rejects.toEqual(rejection(409, "version_exists"));

      const [a, b, c] = [await file(), await file(), await file()];
      detail = await downloadsSvc.createFile(v1.id, { assetId: a.id, isPrimary: false });
      detail = await downloadsSvc.createFile(v1.id, { assetId: b.id, platform: "macOS" });
      let files = detail.versions[0]!.files;
      expect(files.map((f) => f.isPrimary)).toEqual([true, false]);
      expect(detail.currentVersion).toMatchObject({ fileCount: 2, totalSizeBytes: 128 });
      await expect(downloadsSvc.createFile(v1.id, { assetId: a.id })).rejects.toEqual(
        rejection(409, "asset_in_use"),
      );
      detail = await downloadsSvc.updateFile(files[1]!.id, { isPrimary: true, label: "Mac" });
      expect(detail.versions[0]!.files.map((f) => f.isPrimary)).toEqual([false, true]);
      detail = await downloadsSvc.reorderFiles(v1.id, [files[1]!.id, files[0]!.id]);
      expect(detail.versions[0]!.files.map((f) => f.asset.id)).toEqual([b.id, a.id]);

      await getDb()
        .update(schema.downloadFiles)
        .set({ downloadCount: 7 })
        .where(eq(schema.downloadFiles.id, files[0]!.id));
      detail = await downloadsSvc.updateFile(files[0]!.id, { assetId: c.id });
      expect(detail.versions[0]!.files.find((f) => f.id === files[0]!.id)).toMatchObject({
        downloadCount: 7,
        asset: { id: c.id },
      });
      await expectGone(a);

      detail = await downloadsSvc.createVersion(download.id, {
        version: "0.9",
        releasedAt: new Date("2025-01-01"),
        makeCurrent: false,
      });
      expect(detail.currentVersion!.version).toBe("1.0");
      detail = await downloadsSvc.createVersion(download.id, {
        version: "2.0",
        releasedAt: new Date("2026-06-01"),
      });
      expect(detail.versions.filter((v) => v.isCurrent).map((v) => v.version)).toEqual(["2.0"]);
      const v2 = detail.versions.find((v) => v.version === "2.0")!;
      const old = detail.versions.find((v) => v.version === "0.9")!;
      await expect(downloadsSvc.updateVersion(old.id, { version: "2.0" })).rejects.toEqual(
        rejection(409, "version_exists"),
      );
      detail = await downloadsSvc.updateVersion(old.id, { isCurrent: true, changelog: "old" });
      expect(detail.versions.filter((v) => v.isCurrent).map((v) => v.version)).toEqual(["0.9"]);
      detail = await downloadsSvc.deleteVersion(old.id);
      expect(detail.currentVersion!.version).toBe("2.0");

      detail = await downloadsSvc.deleteVersion(v2.id);
      expect(detail.currentVersion!.version).toBe("1.0");
      files = detail.versions[0]!.files;
      detail = await downloadsSvc.deleteFile(files[0]!.id);
      expect(detail.versions[0]!.files).toMatchObject([{ isPrimary: true }]);
      await expectGone(b);
      await expectKept(c);
      await downloadsSvc.deleteDownload(download.id);
      await expectGone(c);
    });

    it("manages screenshots and deletes everything it owns", async () => {
      const [cover, s1, s2, s3, bin] = [
        await upload("cover"),
        await upload("screenshot"),
        await upload("screenshot"),
        await upload("screenshot"),
        await file(),
      ];
      const download = await downloadsSvc.createDownload({ title: "Kit", coverAssetId: cover.id });
      let detail = await downloadsSvc.setScreenshots(download.id, [s1.id, s2.id]);
      detail = await downloadsSvc.setScreenshots(download.id, [s3.id, s1.id]);
      expect(detail.screenshots.map((s) => s.asset.id)).toEqual([s3.id, s1.id]);
      await expectGone(s2);
      await expect(downloadsSvc.setScreenshots(download.id, [bin.id])).rejects.toEqual(
        rejection(422, "invalid_asset"),
      );
      detail = await downloadsSvc.createVersion(download.id, { version: "1" });
      await downloadsSvc.createFile(detail.versions[0]!.id, { assetId: bin.id });
      const cover2 = await upload("cover");
      await downloadsSvc.updateDownload(download.id, { coverAssetId: cover2.id });
      await expectGone(cover);
      await downloadsSvc.deleteDownload(download.id);
      await expectGone(cover2, s1, s3, bin);
    });

    it("shows published downloads publicly and hides them with their category", async () => {
      const category = await categoriesSvc.createCategory({ scope: "download", name: "Hidden Soon" });
      const bin = await file();
      const shot = await upload("screenshot");
      const download = await downloadsSvc.createDownload({
        title: "Public Tool",
        categoryId: category.id,
        summary: "s",
      });
      let detail = await downloadsSvc.createVersion(download.id, { version: "1.0" });
      detail = await downloadsSvc.createFile(detail.versions[0]!.id, { assetId: bin.id });
      await downloadsSvc.setScreenshots(download.id, [shot.id]);
      expect((await getDownloadsIndex()).items).toEqual([]);
      expect(await getDownloadBySlug("public-tool")).toBeNull();
      await downloadsSvc.bulkDownloads({ ids: [download.id], action: "publish" });
      // A version still waiting for its files is not shown.
      await downloadsSvc.createVersion(download.id, { version: "2.0" });

      const index = await getDownloadsIndex();
      expect(index.categories.map((c) => c.id)).toEqual([category.id]);
      expect(index.items[0]).toMatchObject({
        slug: "public-tool",
        fileTypeLabel: "ZIP",
        downloadCount: null,
        currentVersion: {
          version: "1.0",
          fileCount: 1,
          totalSizeBytes: 64,
          primaryFileId: detail.versions[0]!.files[0]!.id,
        },
      });
      const full = (await getDownloadBySlug("public-tool"))!;
      expect(full.versions.map((v) => v.version)).toEqual(["1.0"]);
      expect(full.screenshots).toHaveLength(1);
      const json = JSON.stringify(full);
      expect(json).not.toContain(bin.key);
      expect(json).not.toContain(bin.id);
      expect((await getHomeContent()).hasDownloads).toBe(true);
      expect((await getPublishedDownloadSlugs()).map((s) => s.slug)).toEqual(["public-tool"]);

      await updateSetting("general", { ...DEFAULT_SETTINGS.general, showDownloadCounts: true });
      expect((await getDownloadsIndex()).items[0]!.downloadCount).toBe(0);
      await updateSetting("general", DEFAULT_SETTINGS.general);

      await categoriesSvc.updateCategory(category.id, { isVisible: false });
      expect((await getDownloadsIndex()).items).toEqual([]);
      expect(await getDownloadBySlug("public-tool")).toBeNull();
      expect((await getHomeContent()).hasDownloads).toBe(false);
      await categoriesSvc.updateCategory(category.id, { isVisible: true });

      const [portfolioCategory] = await categoriesSvc.listCategories("portfolio");
      const count = (await getHomeContent()).portfolio.items.length;
      await categoriesSvc.updateCategory(portfolioCategory!.id, { isVisible: false });
      const home = await getHomeContent();
      expect(home.portfolio.items.length).toBe(count - portfolioCategory!.publishedCount);
      expect(home.portfolio.categories.map((c) => c.id)).not.toContain(portfolioCategory!.id);
      await categoriesSvc.updateCategory(portfolioCategory!.id, { isVisible: true });

      await downloadsSvc.deleteDownload(download.id);
      await categoriesSvc.deleteCategory(category.id);
    });
  });

  describe("what is public", () => {
    const withFile = async (title: string, categoryId?: string) => {
      const download = await downloadsSvc.createDownload({ title, categoryId });
      const version = (await downloadsSvc.createVersion(download.id, { version: "1" })).versions[0]!;
      const bin = await upload("download-file");
      const detail = await downloadsSvc.createFile(version.id, { assetId: bin.id });
      return { id: download.id, versionId: version.id, fileId: detail.versions[0]!.files[0]!.id };
    };

    it("drops a published download that has nothing to download", async () => {
      const { id, versionId, fileId } = await withFile("Empties");
      await downloadsSvc.updateDownload(id, { status: "published", isFeatured: true });
      const live = (await getStatsOverview()).counts.downloadsLive;
      expect((await downloadsSvc.getDownload(id)).publicState).toBe("live");

      expect((await downloadsSvc.deleteFile(fileId)).publicState).toBe("no_files");
      expect((await getDownloadsIndex()).items).toEqual([]);
      expect(await getHomeContent()).toMatchObject({ featuredDownloads: [], hasDownloads: false });
      expect(await getPublishedDownloadSlugs()).toEqual([]);
      expect(await getDownloadBySlug("empties")).toBeNull();
      expect((await downloadsSvc.listDownloads({}))[0]!.publicState).toBe("no_files");
      expect((await getStatsOverview()).counts.downloadsLive).toBe(live - 1);
      const response = await fileRoute(new NextRequest("http://localhost/x"), {
        params: Promise.resolve({ fileId }),
      });
      expect(response.status).toBe(404);

      const bin = await upload("download-file");
      expect((await downloadsSvc.createFile(versionId, { assetId: bin.id })).publicState).toBe("live");
      expect((await getDownloadsIndex()).items.map((i) => i.id)).toEqual([id]);

      const added = await downloadsSvc.createVersion(id, { version: "2" });
      expect(added.publicState).toBe("live");
      expect(added.currentVersion).toMatchObject({ version: "2", fileCount: 0 });
      const shown = (await getDownloadBySlug("empties"))!;
      expect(shown.currentVersion!.version).toBe("1");
      expect(shown.versions.map((v) => [v.version, v.isCurrent])).toEqual([["1", true]]);
      await downloadsSvc.deleteDownload(id);
    });

    it("reports why something is not public", async () => {
      const category = await categoriesSvc.createCategory({ scope: "download", name: "State" });
      const { id } = await withFile("Stateful", category.id);
      expect((await downloadsSvc.getDownload(id)).publicState).toBe("draft");
      await downloadsSvc.updateDownload(id, { status: "published" });
      await categoriesSvc.updateCategory(category.id, { isVisible: false });
      expect((await downloadsSvc.getDownload(id)).publicState).toBe("hidden_category");
      await downloadsSvc.deleteDownload(id);
      await categoriesSvc.deleteCategory(category.id);
    });

    it("deleting a hidden category unpublishes its items; a visible one does not", async () => {
      const setup = async (name: string) => {
        const pc = await categoriesSvc.createCategory({ scope: "portfolio", name });
        const dc = await categoriesSvc.createCategory({ scope: "download", name });
        const link = (title: string, status: "draft" | "published") =>
          portfolioSvc.createPortfolioItem({
            title,
            status,
            mediaType: "link",
            externalUrl: "https://example.com",
            categoryId: pc.id,
          });
        const item = await link(`${name} item`, "published");
        const draft = await link(`${name} draft`, "draft");
        const download = await withFile(`${name} download`, dc.id);
        await downloadsSvc.updateDownload(download.id, { status: "published" });
        return { pc, dc, item, draft, download };
      };
      const remove = async (s: Awaited<ReturnType<typeof setup>>) => {
        await portfolioSvc.bulkPortfolio({ ids: [s.item.id, s.draft.id], action: "delete" });
        await downloadsSvc.deleteDownload(s.download.id);
      };
      const visibleIds = async () => [
        ...(await getHomeContent()).portfolio.items.map((i) => i.id),
        ...(await getDownloadsIndex()).items.map((i) => i.id),
      ];

      const hidden = await setup("Secret");
      await categoriesSvc.updateCategory(hidden.pc.id, { isVisible: false });
      await categoriesSvc.updateCategory(hidden.dc.id, { isVisible: false });
      expect((await portfolioSvc.getPortfolioItem(hidden.item.id)).publicState).toBe(
        "hidden_category",
      );
      const before = await visibleIds();
      for (const id of [hidden.pc.id, hidden.dc.id]) {
        expect(await categoriesSvc.deleteCategory(id)).toEqual({
          affectedItems: id === hidden.pc.id ? 2 : 1,
          unpublishedItems: 1,
        });
      }
      expect(await visibleIds()).toEqual(before);
      const drafted = await portfolioSvc.getPortfolioItem(hidden.item.id);
      expect(drafted).toMatchObject({
        status: "draft",
        publicState: "draft",
        categoryId: null,
        publishedAt: hidden.item.publishedAt,
      });
      expect(await downloadsSvc.getDownload(hidden.download.id)).toMatchObject({
        status: "draft",
        publicState: "draft",
      });
      await remove(hidden);

      const shown = await setup("Open");
      const visibleBefore = await visibleIds();
      expect(await categoriesSvc.deleteCategory(shown.pc.id)).toEqual({
        affectedItems: 2,
        unpublishedItems: 0,
      });
      expect(await categoriesSvc.deleteCategory(shown.dc.id)).toEqual({
        affectedItems: 1,
        unpublishedItems: 0,
      });
      expect((await visibleIds()).sort()).toEqual(visibleBefore.sort());
      await remove(shown);
    });

    it("never queries or caches an address that is not a published download", async () => {
      const { id } = await withFile("Cached One");
      await downloadsSvc.updateDownload(id, { status: "published" });
      const perSlug = () => cacheCalls.filter((c) => c[0] === "download");
      cacheCalls.length = 0;
      expect(await getCachedDownloadBySlug("random-thing")).toBeNull();
      expect(await getCachedDownloadBySlug("Not A Slug")).toBeNull();
      expect(perSlug()).toEqual([]);
      expect((await getCachedDownloadBySlug("cached-one"))!.id).toBe(id);
      expect(perSlug()).toEqual([["download", "cached-one"]]);
      await downloadsSvc.deleteDownload(id);
    });
  });

  describe("public file route", () => {
    const request = (ip: string, headers: Record<string, string> = {}, method = "GET") =>
      new NextRequest("http://localhost/api/downloads/file/x", {
        method,
        headers: { "x-forwarded-for": ip, ...headers },
      });
    const events = () => getDb().$count(schema.downloadEvents);
    const downloadSlug = async () => (await downloadsSvc.getDownload(downloadId)).slug;
    let fileId = "";
    let downloadId = "";

    beforeAll(async () => {
      const bin = await upload("download-file", "أداة.zip");
      const download = await downloadsSvc.createDownload({ title: "Routed" });
      downloadId = download.id;
      const version = (await downloadsSvc.createVersion(download.id, { version: "1" })).versions[0]!;
      const detail = await downloadsSvc.createFile(version.id, { assetId: bin.id });
      fileId = detail.versions[0]!.files[0]!.id;
    });
    afterAll(async () => {
      await downloadsSvc.deleteDownload(downloadId);
    });

    const get = (ip: string, headers?: Record<string, string>, id = fileId) =>
      fileRoute(request(ip, headers), { params: Promise.resolve({ fileId: id }) });

    it("404s a draft and unknown ids", async () => {
      expect((await get("10.0.0.1")).status).toBe(404);
      expect((await get("10.0.0.1", {}, "nope")).status).toBe(404);
      expect((await get("10.0.0.1", {}, downloadId)).status).toBe(404);
    });

    it("redirects to an attachment and counts once, except HEAD, prefetch and crawlers", async () => {
      await downloadsSvc.updateDownload(downloadId, { status: "published" });
      const before = (await downloadsSvc.getDownload(downloadId)).updatedAt;
      const response = await get("10.0.0.2");
      expect(response.status).toBe(302);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("x-robots-tag")).toBe("noindex");
      const file = await fetch(response.headers.get("location")!);
      expect(file.headers.get("content-disposition")).toContain("attachment;");
      expect(await events()).toBe(1);

      const head = await fileHead(request("10.0.0.2", {}, "HEAD"), { params: Promise.resolve({ fileId }) });
      expect(head.status).toBe(302);
      await get("10.0.0.2", { "sec-purpose": "prefetch" });
      await get("10.0.0.2", { "user-agent": "Googlebot/2.1" });
      expect(await events()).toBe(1);
      const detail = await downloadsSvc.getDownload(downloadId);
      expect(detail).toMatchObject({ downloadCount: 1, updatedAt: before });
      expect(detail.versions[0]!.files[0]!.downloadCount).toBe(1);
    });

    it("limits one visitor to 20 a minute", async () => {
      for (let i = 0; i < 20; i++) {
        expect((await get("10.0.0.3", { "user-agent": "bot/1" })).status).toBe(302);
      }
      const limited = await get("10.0.0.3");
      expect(limited.status).toBe(429);
      expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
      expect((await get("10.0.0.4", { "user-agent": "bot/1" })).status).toBe(302);
      const [row] = await getDb().select().from(schema.rateLimitEvents).limit(1);
      expect(row?.subject).toMatch(/^[0-9a-f]{32}$/);
    });

    /** As if this address had already had `count` downloads, `minutesAgo` ago. */
    const spent = (ip: string, count: number, minutesAgo: number) =>
      getDb()
        .insert(schema.rateLimitEvents)
        .values(
          Array.from({ length: count }, () => ({
            bucket: "download-file",
            subject: rateLimitSubject(ip),
            createdAt: new Date(Date.now() - minutesAgo * 60_000),
          })),
        );

    it("limits one visitor to 120 an hour, says for how long, and frees the budget", async () => {
      const bot = { "user-agent": "bot/1" };
      await spent("10.0.2.1", 119, 30);
      expect((await get("10.0.2.1", bot)).status).toBe(302);
      for (let i = 0; i < 3; i++) {
        const refused = await get("10.0.2.1", bot);
        expect(refused.status).toBe(429);
        expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(29 * 60);
        expect(Number(refused.headers.get("retry-after"))).toBeLessThanOrEqual(30 * 60);
      }
      const page = await get("10.0.2.1", { accept: "text/html" });
      expect([page.status, page.headers.get("location")]).toEqual([303, `/downloads/${await downloadSlug()}?refused=rate`]);
      expect((await fileHead(request("10.0.2.1", {}, "HEAD"), { params: Promise.resolve({ fileId }) })).status).toBe(429);
      // Once the hour has passed, the refused tries above do not hold the block.
      await spent("10.0.2.2", 120, 61);
      expect((await get("10.0.2.2", bot)).status).toBe(302);
    });

    it("lets a visitor take every file of a ten file download", async () => {
      for (let i = 0; i < 10; i++) {
        const head = await fileHead(request("10.0.2.3", {}, "HEAD"), { params: Promise.resolve({ fileId }) });
        expect([head.status, (await get("10.0.2.3", { "user-agent": "bot/1" })).status]).toEqual([302, 302]);
      }
    });

    it("keeps serving but stops counting during a flood", async () => {
      await getDb()
        .insert(schema.downloadEvents)
        .values(Array.from({ length: 600 }, () => ({ downloadId })));
      const count = await events();
      expect((await get("10.0.0.5")).status).toBe(302);
      expect(await events()).toBe(count);
      await getDb().delete(schema.downloadEvents);
    });

    const check = (ip: string) =>
      fileHead(request(ip, {}, "HEAD"), { params: Promise.resolve({ fileId }) });

    const navigate = (ip: string, id = fileId) =>
      get(ip, { accept: "text/html,application/xhtml+xml,*/*;q=0.8" }, id);
    const slug = () => downloadSlug();

    it("refuses the pre-check when the download itself would be refused, spending nothing", async () => {
      for (let i = 0; i < 19; i++) await get("10.0.1.1", { "user-agent": "bot/1" });
      const spent = () =>
        getDb().$count(schema.rateLimitEvents, eq(schema.rateLimitEvents.bucket, "download-file"));
      const before = await spent();
      expect((await check("10.0.1.1")).status).toBe(302);
      expect(await spent()).toBe(before);
      expect((await get("10.0.1.1", { "user-agent": "bot/1" })).status).toBe(302);
      const refused = await check("10.0.1.1");
      expect(refused.status).toBe(429);
      expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
      expect((await check("10.0.1.2")).status).toBe(302);
    });

    it("sends a refused navigation back to the download's page, and answers JSON otherwise", async () => {
      for (let i = 0; i < 20; i++) await get("10.0.1.3", { "user-agent": "bot/1" });
      const page = await navigate("10.0.1.3");
      expect([page.status, page.headers.get("location")]).toEqual([
        303,
        `/downloads/${await slug()}?refused=rate`,
      ]);
      expect(Number(page.headers.get("retry-after"))).toBeGreaterThan(0);
      const json = await get("10.0.1.3", { accept: "application/json" });
      expect([json.status, (await json.json()).error.code]).toEqual([429, "rate_limited"]);

      vi.stubEnv("R2_PUBLIC_BUCKET", "");
      expect((await navigate("10.0.1.4")).headers.get("location")).toBe(
        `/downloads/${await slug()}?refused=down`,
      );
      vi.stubEnv("R2_PUBLIC_BUCKET", storageEnv!.publicBucket);
      for (const id of [downloadId, "nope"]) {
        expect((await navigate("10.0.1.4", id)).headers.get("location")).toBe(
          "/downloads?refused=gone",
        );
      }
    });

    it("says so before the visitor leaves when storage does not answer", async () => {
      // Accepts the connection and never replies.
      const sockets: Socket[] = [];
      const silent = createServer((socket) => sockets.push(socket));
      await new Promise<void>((done) => silent.listen(0, "127.0.0.1", done));
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      const { endpoint } = storageEnv!;
      try {
        vi.stubEnv("R2_ENDPOINT", `http://127.0.0.1:${(silent.address() as AddressInfo).port}`);
        for (const ask of [check, get]) {
          const started = Date.now();
          expect((await ask("10.0.0.7")).status).toBe(503);
          expect(Date.now() - started).toBeLessThan(5000);
        }
      } finally {
        vi.stubEnv("R2_ENDPOINT", endpoint);
        quiet.mockRestore();
        sockets.forEach((socket) => socket.destroy());
        silent.close();
      }
    }, 20_000);

    it("checks before the visitor leaves even a file with no recorded ETag", async () => {
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      const [{ asset }] = await getDb()
        .select({ asset: schema.mediaAssets })
        .from(schema.downloadFiles)
        .innerJoin(schema.mediaAssets, eq(schema.mediaAssets.id, schema.downloadFiles.assetId))
        .where(eq(schema.downloadFiles.id, fileId));
      await getDb()
        .update(schema.mediaAssets)
        .set({ etag: null })
        .where(eq(schema.mediaAssets.id, asset.id));
      expect((await check("10.0.0.8")).status).toBe(302);
      await getStorage().s3.send(
        new DeleteObjectCommand({ Bucket: storageEnv!.privateBucket, Key: asset.storageKey }),
      );
      expect((await check("10.0.0.8")).status).toBe(503);
      // The download itself asks storage no more than it did.
      expect((await get("10.0.0.8", { "user-agent": "bot/1" })).status).toBe(302);
      quiet.mockRestore();
    });

    it("answers 503 without storage", async () => {
      vi.stubEnv("R2_PUBLIC_BUCKET", "");
      expect((await get("10.0.0.6")).status).toBe(503);
      vi.stubEnv("R2_PUBLIC_BUCKET", storageEnv!.publicBucket);
    });
  });

  describe("rate limits", () => {
    it("never lets parallel requests exceed a limit, and refusals do not extend it", async () => {
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          takeRateLimit("t", "10.1.0.1", { limit: 5, windowSeconds: 60 }),
        ),
      );
      expect(results.filter((r) => r.allowed).length).toBeLessThanOrEqual(5);
    });

    it("applies the global cap across visitors", async () => {
      const options = { limit: 5, windowSeconds: 60, globalLimit: 3, globalWindowSeconds: 3600 };
      for (let i = 0; i < 3; i++) {
        expect((await takeRateLimit("g", `10.2.0.${i}`, options)).allowed).toBe(true);
      }
      const refused = await takeRateLimit("g", "10.2.0.9", options);
      expect(refused.allowed).toBe(false);
      expect(refused.retryAfterSeconds).toBeGreaterThan(3000);
    });

    it("limits the contact form to 5 messages per 10 minutes", async () => {
      vi.stubEnv("RESEND_API_KEY", "");
      const send = (ip: string) =>
        contact(
          new Request("http://localhost/api/contact", {
            method: "POST",
            headers: { "x-forwarded-for": ip, host: "localhost", origin: "http://localhost" },
            body: JSON.stringify({ name: "A", email: "a@example.com", message: "hi" }),
          }),
        );
      // Without a Resend key an allowed message gets as far as "not configured".
      for (let i = 0; i < 5; i++) expect((await send("10.3.0.1")).status).toBe(500);
      const limited = await send("10.3.0.1");
      expect(limited.status).toBe(429);
      expect(await limited.json()).toEqual({ ok: false, error: expect.stringContaining("email me") });
      expect((await send("10.3.0.2")).status).toBe(500);
    });
  });

  describe("settings", () => {
    it("round-trips and repairs old rows", async () => {
      const social = { ...DEFAULT_SETTINGS.social, email: "new@example.com" };
      expect((await updateSetting("social", social)).settings.social).toEqual(social);
      await updateSetting("textOverrides", { hero_l1: { en: "Hi", ar: " " } });
      expect((await getPublicSettings()).textOverrides).toEqual({ hero_l1: { en: "Hi" } });
      await expect(updateSetting("social", { ...social, behance: "nope" })).rejects.toThrow();

      await getDb()
        .update(schema.siteSettings)
        .set({ value: { availableForWork: false } })
        .where(eq(schema.siteSettings.key, "general"));
      expect((await getSiteSettings()).general).toEqual({
        ...DEFAULT_SETTINGS.general,
        availableForWork: false,
      });
      await updateSetting("general", DEFAULT_SETTINGS.general);
      await updateSetting("social", DEFAULT_SETTINGS.social);
      await updateSetting("textOverrides", {});
    });
  });

  describe("settings saved from two places", () => {
    const general = DEFAULT_SETTINGS.general;
    const conflict = { status: 409, code: "conflict" };
    const version = async (key: SettingsKey) => (await getSiteSettingsWithVersions()).versions[key];
    const forget = (key: SettingsKey) =>
      getDb().delete(schema.siteSettings).where(eq(schema.siteSettings.key, key));

    afterAll(async () => {
      for (const key of SETTINGS_KEYS) await updateSetting(key, DEFAULT_SETTINGS[key]);
    });

    it("refuses a save based on an out-of-date copy, so the other save stands", async () => {
      const opened = await version("general");
      const a = await updateSetting("general", { ...general, showDownloadCounts: false }, opened);
      await expect(
        updateSetting("general", { ...general, seoTitle: "From tab B" }, opened),
      ).rejects.toMatchObject(conflict);
      expect((await getSiteSettings()).general).toEqual(a.settings.general);
      expect(await version("general")).toBe(a.versions.general);
    });

    it("changes the version on every write of the group and of no other", async () => {
      const seen = new Set([await version("general")]);
      const other = await version("social");
      for (let i = 0; i < 5; i += 1) seen.add((await updateSetting("general", general)).versions.general);
      expect(seen.size).toBe(6);
      expect(await version("social")).toBe(other);
    });

    it("lets only one of two simultaneous saves with the same version through", async () => {
      for (const neverSaved of [false, true]) {
        for (let round = 0; round < 5; round += 1) {
          if (neverSaved) await forget("general");
          const base = await version("general");
          const results = await Promise.allSettled(
            ["one", "two"].map((seoTitle) =>
              updateSetting("general", { ...general, seoTitle }, base),
            ),
          );
          expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
        }
      }
    });

    it("gives a group never saved a fixed version that a first save can name", async () => {
      await forget("textOverrides");
      await forget("social");
      const fresh = await version("textOverrides");
      expect(await version("social")).toBe(fresh);
      const saved = await updateSetting("textOverrides", { hero_l1: { en: "A", ar: "" } }, fresh);
      expect(saved.versions.textOverrides).not.toBe(fresh);
      await expect(
        updateSetting("textOverrides", { hero_l1: { en: "B", ar: "" } }, fresh),
      ).rejects.toMatchObject(conflict);
      expect((await getSiteSettings()).textOverrides).toEqual({ hero_l1: { en: "A" } });
    });
  });

  describe("links the owner leaves empty", () => {
    const socialKeys = [
      "behance",
      "instagram",
      "tiktok",
      "linkedin",
      "whatsapp",
      "whatsappDisplay",
      "email",
    ] as const;
    const blank = Object.fromEntries(socialKeys.map((key) => [key, "  "]));
    const empty = Object.fromEntries(socialKeys.map((key) => [key, ""]));
    const general = { ...DEFAULT_SETTINGS.general, behanceProfileUrl: " " };

    it.each(socialKeys)("saves an empty %s, and the default does not come back", async (key) => {
      await updateSetting("social", { ...DEFAULT_SETTINGS.social, [key]: "" });
      expect((await getPublicSettings()).social).toEqual({ ...DEFAULT_SETTINGS.social, [key]: "" });
    });

    it("saves everything empty, whitespace counting as empty", async () => {
      await updateSetting("social", blank);
      await updateSetting("general", general);
      const settings = await getPublicSettings();
      expect(settings.social).toEqual(empty);
      expect(settings.general.behanceProfileUrl).toBe("");
      await updateSetting("social", DEFAULT_SETTINGS.social);
      await updateSetting("general", DEFAULT_SETTINGS.general);
    });

    it.each([
      ["social", "behance", "behance.net/me"],
      ["social", "whatsapp", "+20 102 174 6931"],
      ["social", "email", "not-an-address"],
      ["general", "behanceProfileUrl", "javascript:alert(1)"],
    ] as const)("still refuses a %s.%s that is present but wrong", async (key, field, value) => {
      await expect(
        updateSetting(key, { ...DEFAULT_SETTINGS[key], [field]: value }),
      ).rejects.toThrow();
    });
  });

  describe("cuts without a preview", () => {
    it("counts a removed file as no preview, on exactly the cuts the list shows", async () => {
      const cut = async (title: string, part: "coverAssetId" | "mediaAssetId") => {
        const asset = await upload(part === "coverAssetId" ? "cover" : "portfolio-image");
        const item = await portfolioSvc.createPortfolioItem({
          title,
          mediaType: "image",
          [part]: asset.id,
        });
        return { item, asset };
      };
      const counted = async () => (await getStatsOverview()).counts.portfolioWithoutPreview;
      const listed = async () =>
        (await portfolioSvc.listPortfolio({ missing: "cover" })).map((i) => i.id);
      const cuts = [
        await cut("Broken cover", "coverAssetId"),
        await cut("Broken picture", "mediaAssetId"),
        await cut("Healthy", "coverAssetId"),
      ];
      const before = await counted();
      const marker = await brokenFilesMarker();
      expect(await brokenFilesMarker()).toBe(marker);
      for (const { asset } of cuts.slice(0, 2)) {
        await getDb()
          .update(schema.mediaAssets)
          .set({ brokenAt: new Date() })
          .where(eq(schema.mediaAssets.id, asset.id));
      }
      expect(await brokenFilesMarker()).not.toBe(marker);
      expect(await counted()).toBe(before + 2);
      const ids = await listed();
      expect(ids.length).toBe(await counted());
      expect(cuts.map((c) => ids.includes(c.item.id))).toEqual([true, true, false]);
      for (const { item } of cuts) await portfolioSvc.deletePortfolioItem(item.id);
    });
  });

  describe("files", () => {
    it("lists with usage, filters and pages through every row", async () => {
      await ageAllUploads();
      await assetsSvc.cleanupAssets({ unused: true, pending: true, deleting: true });
      const used = await upload("cover", "used.png");
      const free = await upload("download-file", "50%_free.zip");
      const item = await portfolioSvc.createPortfolioItem({
        title: "holder",
        mediaType: "link",
        coverAssetId: used.id,
      });
      // Identical timestamps down to the microsecond must not lose a row between pages.
      await getDb()
        .update(schema.mediaAssets)
        .set({ createdAt: sql`'2026-01-01 00:00:00.123456+00'` })
        .where(eq(schema.mediaAssets.status, "ready"));
      const seen: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await assetsSvc.listAssets({ limit: 1, cursor });
        seen.push(...page.assets.map((a) => a.id));
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      expect(seen.sort()).toEqual([used.id, free.id].sort());

      const only = async (query: Partial<Parameters<typeof assetsSvc.listAssets>[0]>) =>
        (await assetsSvc.listAssets({ limit: 50, ...query })).assets.map((a) => a.id);
      expect(await only({ usage: "used" })).toEqual([used.id]);
      expect(await only({ usage: "unused" })).toEqual([free.id]);
      expect(await only({ bucket: "private" })).toEqual([free.id]);
      expect(await only({ kind: "image" })).toEqual([used.id]);
      expect(await only({ q: "%_fr" })).toEqual([free.id]);
      expect((await assetsSvc.getAsset(used.id)).usage).toEqual([
        {
          type: "portfolio-cover",
          entityId: item.id,
          title: "holder",
          adminPath: `/admin/portfolio/${item.id}`,
        },
      ]);
      expect(await assetsSvc.assetDownloadUrl(used.id)).toContain(storageEnv!.publicBucket);
      expect(await assetsSvc.assetDownloadUrl(free.id)).toContain("X-Amz-Signature");

      await expect(assetsSvc.deleteAsset(used.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      await assetsSvc.deleteAsset(free.id);
      await expectGone(free);
      await portfolioSvc.deletePortfolioItem(item.id);
    });

    it("keeps a file whose delete failed, until a later purge removes it", async () => {
      const cover = await upload("cover");
      const item = await portfolioSvc.createPortfolioItem({
        title: "f",
        mediaType: "link",
        coverAssetId: cover.id,
      });
      const { s3 } = getStorage();
      const send = s3.send.bind(s3);
      const broken = vi.spyOn(s3, "send").mockImplementation(((command: never) =>
        (command as object) instanceof DeleteObjectCommand
          ? Promise.reject(new Error("storage is down"))
          : send(command)) as never);
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      await portfolioSvc.deletePortfolioItem(item.id);
      broken.mockRestore();
      quiet.mockRestore();
      expect((await assetRow(cover.id))?.status).toBe("deleting");
      expect((await getStatsOverview()).storage.deletingCount).toBe(1);
      expect(await assetsSvc.cleanupAssets({ deleting: true })).toEqual({
        deleted: 1,
        failed: 0,
        kept: 0,
      });
      await expectGone(cover);
    });

    it("housekeeping removes abandoned uploads once an hour", async () => {
      const [abandoned, recent, used] = [
        await upload("cover"),
        await upload("cover"),
        await upload("cover"),
      ];
      const item = await portfolioSvc.createPortfolioItem({
        title: "keeper",
        mediaType: "link",
        coverAssetId: used.id,
      });
      const stale = await createUpload({
        purpose: "cover",
        filename: "p.png",
        contentType: "",
        size: 9,
      });
      await backdate(abandoned.id, 49);
      await backdate(used.id, 49);
      await backdate(recent.id, 1);
      await backdate(stale.asset.id, 25);
      await getDb()
        .insert(schema.loginAttempts)
        .values({ ip: "x", kind: "login", success: false, createdAt: new Date(0) });

      await releaseSlot();
      const runs = await Promise.all([runHousekeeping(), runHousekeeping()]);
      expect(runs.map((r) => r.ran).sort()).toEqual([false, true]);
      expect(runs.reduce((sum, r) => sum + r.purged, 0)).toBe(2);
      await expectGone(abandoned);
      expect(await assetRow(stale.asset.id)).toBeUndefined();
      await expectKept(recent, used);
      expect(await getDb().$count(schema.loginAttempts, eq(schema.loginAttempts.ip, "x"))).toBe(0);

      await backdate(recent.id, 49);
      expect((await runHousekeeping()).ran).toBe(false);
      await expectKept(recent);
      await getDb()
        .update(schema.siteSettings)
        .set({ updatedAt: sql`now() - interval '61 minutes'` })
        .where(eq(schema.siteSettings.key, HOUSEKEEPING_KEY));
      expect(await runHousekeeping()).toMatchObject({ ran: true, purged: 1 });
      await expectGone(recent);
      await portfolioSvc.deletePortfolioItem(item.id);
    });

    it("cleanup spares uploads finished in the last hour; one file can still be deleted", async () => {
      await ageAllUploads();
      await assetsSvc.cleanupAssets({ unused: true });
      const [old, fresh, slow] = [await upload("cover"), await upload("cover"), await upload("cover")];
      await getDb()
        .update(schema.mediaAssets)
        .set({ updatedAt: sql`now() - interval '61 minutes'` })
        .where(eq(schema.mediaAssets.id, old.id));
      // Started long ago, finished just now: completion time is what counts.
      await backdate(slow.id, 30);
      expect(await assetsSvc.cleanupAssets({})).toEqual({ deleted: 0, failed: 0, kept: 0 });
      await expectKept(old, fresh, slow);
      expect(await assetsSvc.cleanupAssets({ unused: true })).toEqual({
        deleted: 1,
        failed: 0,
        kept: 2,
      });
      await expectGone(old);
      await expectKept(fresh, slow);
      await assetsSvc.deleteAsset(fresh.id);
      await assetsSvc.deleteAsset(slow.id);
      await expectGone(fresh, slow);
    });
  });

  describe("stats", () => {
    it("adds up after a known sequence", async () => {
      await ageAllUploads();
      await assetsSvc.cleanupAssets({ unused: true, pending: true, deleting: true });
      await getDb().delete(schema.downloadEvents);
      const before = await getStatsOverview();
      expect(before.storage).toMatchObject({ totalBytes: 0, unusedCount: 0, byKind: [] });

      const cover = await upload("cover", "c.png", 100);
      const bin = await upload("download-file", "t.zip", 300);
      await upload("screenshot", "loose.png", 50);
      await createUpload({ purpose: "cover", filename: "p.png", contentType: "", size: 9 });
      const download = await downloadsSvc.createDownload({ title: "Counted", coverAssetId: cover.id });
      const version = (await downloadsSvc.createVersion(download.id, { version: "1" })).versions[0]!;
      await downloadsSvc.createFile(version.id, { assetId: bin.id });
      await getDb()
        .update(schema.downloads)
        .set({ downloadCount: 5 })
        .where(eq(schema.downloads.id, download.id));
      const day = 86_400_000;
      await getDb()
        .insert(schema.downloadEvents)
        .values(
          [0, 0, 2, 45].map((ago) => ({
            downloadId: download.id,
            createdAt: new Date(Date.now() - ago * day),
          })),
        );

      const after = await getStatsOverview();
      expect(after.counts).toMatchObject({
        portfolioTotal: 8,
        portfolioPublished: 8,
        portfolioDrafts: 0,
        links: 8,
        videos: 0,
        images: 0,
        downloadsTotal: before.counts.downloadsTotal + 1,
        portfolioCategories: 5,
        downloadCategories: 6,
        services: 6,
        clients: 10,
        files: 3,
      });
      expect(after.storage).toEqual({
        totalBytes: 450,
        publicBytes: 150,
        privateBytes: 300,
        byKind: [
          { kind: "archive", count: 1, bytes: 300 },
          { kind: "image", count: 2, bytes: 150 },
        ],
        unusedCount: 1,
        unusedBytes: 50,
        pendingCount: before.storage.pendingCount + 1,
        deletingCount: 0,
      });
      expect(after.downloads).toMatchObject({
        total: 5,
        last30Days: 3,
        top: [{ id: download.id, slug: "counted", title: "Counted", downloadCount: 5 }],
      });
      expect(after.downloads.byDay).toHaveLength(30);
      expect(after.downloads.byDay.at(-1)!.count).toBe(2);
      expect(after.downloads.byDay.at(-3)!.count).toBe(1);
      expect(after.recentUploads).toHaveLength(3);
      expect(after.recentContent).toHaveLength(8);
      expect(after.recentContent[0]).toMatchObject({
        type: "download",
        id: download.id,
        adminPath: `/admin/downloads/${download.id}`,
      });
    });
  });

  // Last: it repoints the database.
  describe("hero picture", () => {
    const publicHero = async () => (await getHomeContent()).hero;
    const builtIn = { visual: "picture", picture: null };
    const set = (assetId: string | null, visual: "picture" | "rings" = "picture", style: "cutout" | "framed" = "cutout") =>
      siteMediaSvc.updateHero({ visual, style, assetId });
    const assetUpdate = (id: string, values: Partial<typeof schema.mediaAssets.$inferInsert>) =>
      getDb().update(schema.mediaAssets).set(values).where(eq(schema.mediaAssets.id, id));

    it("starts as the built-in picture, without a row or a database", async () => {
      expect(await siteMediaSvc.getHeroSettings()).toEqual({ visual: "picture", style: "cutout", asset: null, updatedAt: null });
      expect(await publicHero()).toEqual(builtIn);
      expect(defaultHomeContent().hero).toEqual(builtIn);
    });

    it("sets, restyles, replaces and removes without leaving files behind", async () => {
      const first = await upload("hero-picture");
      const saved = await set(first.id);
      expect(saved.asset?.id).toBe(first.id);
      expect(saved.updatedAt).not.toBeNull();
      expect((await publicHero()).picture).toMatchObject({ width: 40, height: 30, style: "cutout" });
      expect((await publicHero()).picture?.url).toContain("/hero/");

      expect((await set(first.id, "picture", "framed")).asset?.id).toBe(first.id);
      expect((await publicHero()).picture?.style).toBe("framed");
      await set(first.id, "rings", "framed");
      expect((await publicHero()).visual).toBe("rings");
      await expectKept(first);

      const second = await upload("hero-picture");
      await set(second.id);
      await expectGone(first);
      await expectKept(second);

      expect((await set(null, "rings")).asset).toBeNull();
      await expectGone(second);
      expect(await publicHero()).toEqual({ visual: "rings", picture: null });
      await set(null);
      expect(await publicHero()).toEqual(builtIn);
    });

    it("takes only a ready, whole, unused picture of its own purpose", async () => {
      const wrong = await upload("cover");
      await expect(set(wrong.id)).rejects.toEqual(rejection(422, "invalid_asset"));
      const pending = await createUpload({ purpose: "hero-picture", filename: "p.png", contentType: "", size: 64 });
      await expect(set(pending.asset.id)).rejects.toEqual(rejection(422, "invalid_asset"));
      const file = await upload("hero-picture");
      await assetUpdate(file.id, { brokenAt: new Date() });
      await expect(set(file.id)).rejects.toEqual(rejection(422, "invalid_asset"));
      await assetUpdate(file.id, { brokenAt: null, width: null });
      await expect(set(file.id)).rejects.toEqual(rejection(422, "invalid_asset"));
      await assetUpdate(file.id, { width: 40 });
      const [client] = await getDb().insert(schema.clients).values({ name: "Holds it", logoAssetId: file.id }).returning();
      await expect(set(file.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      await getDb().delete(schema.clients).where(eq(schema.clients.id, client!.id));
      expect((await siteMediaSvc.getHeroSettings()).asset).toBeNull();
      await assetsSvc.deleteAsset(file.id);
      await assetsSvc.deleteAsset(wrong.id);
      await assetsSvc.deleteAsset(pending.asset.id);
    });

    it("refuses a save from a copy that is out of date, deleting nothing", async () => {
      const update = (assetId: string | null, baseUpdatedAt?: string | null) =>
        siteMediaSvc.updateHero({ visual: "picture", style: "cutout", assetId, baseUpdatedAt });
      await getDb().delete(schema.siteMedia);
      const first = await update(null, null);
      await expect(update(null, null)).rejects.toEqual(rejection(409, "conflict"));

      const file = await upload("hero-picture");
      const tabA = await update(file.id, first.updatedAt);
      await expect(update(null, first.updatedAt)).rejects.toEqual(rejection(409, "conflict"));
      await expectKept(file);
      expect((await siteMediaSvc.getHeroSettings()).asset?.id).toBe(file.id);

      await update(null, tabA.updatedAt);
      await expectGone(file);
      expect((await update(null)).asset).toBeNull();
    });

    it("counts a broken or unmeasured file in the slot as none, and still lets it be changed", async () => {
      const file = await upload("hero-picture");
      await set(file.id, "picture", "framed");
      await assetUpdate(file.id, { width: null });
      expect((await publicHero()).picture).toBeNull();
      await assetUpdate(file.id, { width: 40, brokenAt: new Date() });
      expect((await publicHero()).picture).toBeNull();
      expect((await siteMediaSvc.getHeroSettings()).asset).toBeNull();
      await set(file.id, "rings");
      await set(null);
      await expectGone(file);
    });

    it("is kept by housekeeping and clean-up, and refused by Files delete", async () => {
      const file = await upload("hero-picture");
      await set(file.id);
      await backdate(file.id, 100);
      await ageAllUploads();
      await releaseSlot();
      await runHousekeeping();
      await assetsSvc.cleanupAssets({ unused: true, pending: false, deleting: false });
      await expectKept(file);
      expect((await assetsSvc.getAsset(file.id)).usage).toEqual([
        { type: "site-hero", entityId: "hero", title: "Hero picture", adminPath: "/admin/settings?tab=hero" },
      ]);
      await expect(assetsSvc.deleteAsset(file.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      await expectKept(file);
      await set(null);
      await expectGone(file);
    });
  });

  describe("cut reviews", () => {
    const context = (slug: string) => ({ params: Promise.resolve({ slug }) });
    const post = (slug: string, body: object, ip = "10.9.0.1", origin = "http://localhost") =>
      reviewsPost(
        new Request(`http://localhost/api/cuts/${slug}/reviews`, {
          method: "POST",
          headers: { "x-forwarded-for": ip, host: "localhost", origin },
          body: JSON.stringify(body),
        }),
        context(slug),
      );
    const get = async (slug: string) => {
      const res = await reviewsGet(new Request(`http://localhost/api/cuts/${slug}/reviews`), context(slug));
      return { status: res.status, ...(await res.json()) };
    };
    const rows = () => getDb().select().from(schema.cutReviews);
    const rating = async (id: string) => (await getHomeContent()).portfolio.items.find((i) => i.id === id)?.rating;
    const cut = async (title: string, status: "published" | "draft" = "published") =>
      (
        await getDb()
          .insert(schema.portfolioItems)
          .values({ slug: title, title, status, externalUrl: "https://example.com" })
          .returning()
      )[0]!;

    beforeAll(() => {
      vi.stubEnv("TRUST_PROXY_HEADERS", "1");
    });
    beforeEach(async () => {
      await getDb().delete(schema.cutReviews);
      await getDb().delete(schema.rateLimitEvents);
      await updateSetting("reviews", DEFAULT_SETTINGS.reviews);
    });
    afterAll(async () => {
      await updateSetting("reviews", DEFAULT_SETTINGS.reviews);
      await getDb().delete(schema.portfolioItems).where(inArray(schema.portfolioItems.slug, ["rated", "unrated", "unseen"]));
    });

    it("stores, replaces per visitor, and never shows what is not approved", async () => {
      const rated = await cut("rated");
      const res = await post("rated", { rating: 5 });
      expect([res.status, await res.json()]).toEqual([200, { ok: true, data: { status: "approved" } }]);
      expect(await rating(rated.id)).toEqual({ average: 5, count: 1 });

      expect(await (await post("rated", { rating: 2, comment: "secret words", lang: "ar" })).json()).toEqual({ ok: true, data: { status: "pending" } });
      expect(await rows()).toHaveLength(1);
      expect((await rows())[0]!.visitorHash).not.toContain("10.9");
      expect(await rating(rated.id)).toBeNull();
      expect(JSON.stringify(await get("rated"))).not.toContain("secret");

      await post("rated", { rating: 4, comment: "<b>good</b>", authorName: "Mo" }, "10.9.0.2");
      await post("rated", { rating: 3 }, "10.9.0.3");
      await post("rated", { rating: 4 }, "10.9.0.4");
      const listed = await reviewsSvc.listReviews({ status: "pending", page: 1 });
      expect([listed.total, listed.pageSize, listed.counts]).toEqual([2, 25, { pending: 2, approved: 2, hidden: 0 }]);
      expect((await getStatsOverview()).pendingReviews).toBe(2);

      const good = listed.items.find((i) => i.comment === "<b>good</b>")!;
      expect(good.cut).toEqual({ id: rated.id, title: "rated", slug: "rated" });
      expect((await reviewsSvc.setReviewStatus(good.id, "approved")).status).toBe("approved");
      expect(await get("rated")).toMatchObject({
        status: 200,
        data: { enabled: true, average: 3.7, count: 3, reviews: [{ rating: 4, comment: "<b>good</b>", authorName: "Mo" }] },
      });
      expect((await get("rated")).data.reviews).toHaveLength(1);
      expect(await rating(rated.id)).toEqual({ average: 3.7, count: 3 });

      await reviewsSvc.setReviewStatus(good.id, "hidden");
      expect((await get("rated")).data.reviews).toEqual([]);
      expect(await rating(rated.id)).toEqual({ average: 3.5, count: 2 });

      const ids = (await rows()).map((r) => r.id);
      const gone = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
      expect(await reviewsSvc.bulkReviews({ ids: [...ids, gone], action: "approve" })).toEqual({ updated: 4, skipped: [{ id: gone, reason: "not_found" }] });
      await reviewsSvc.deleteReview(good.id);
      await expect(reviewsSvc.deleteReview(good.id)).rejects.toEqual(rejection(404, "not_found"));
      expect((await reviewsSvc.bulkReviews({ ids, action: "delete" })).updated).toBe(3);
      expect(await rows()).toEqual([]);
    });

    it.each([false, true])("keeps a hidden review hidden through any edit (automatic approval: %s)", async (autoApprove) => {
      await cut("rated").catch(() => {});
      await updateSetting("reviews", { enabled: true, autoApprove });
      const send = async (body: object) => (await (await post("rated", body, "10.9.3.1")).json()).data.status;
      await send({ rating: 5 });
      const [row] = await rows();
      await reviewsSvc.setReviewStatus(row!.id, "hidden");

      for (const body of [{ rating: 4 }, { rating: 3, comment: "new words", authorName: "Mo" }]) {
        expect(await send(body)).toBe("pending");
        expect((await rows()).map((r) => [r.status, r.rating])).toEqual([["hidden", body.rating]]);
        expect((await get("rated")).data).toMatchObject({ count: 0, reviews: [] });
      }
      expect((await rows())[0]).toMatchObject({ comment: "new words", authorName: "Mo" });
      await reviewsSvc.setReviewStatus(row!.id, "approved");
      expect((await get("rated")).data.count).toBe(1);
    });

    it("keeps one review per browser at an address, while the limit counts the address", async () => {
      await cut("rated").catch(() => {});
      const one = "11111111-1111-4111-8111-111111111111";
      const two = "22222222-2222-4222-8222-222222222222";
      const send = async (body: object, ip = "10.9.2.1") => (await (await post("rated", body, ip)).json()).data?.status;
      expect(await send({ rating: 5, comment: "mine", visitorId: one })).toBe("pending");
      await send({ rating: 4, visitorId: two });
      expect(await rows()).toHaveLength(2);

      const [first] = (await rows()).filter((r) => r.comment === "mine");
      await reviewsSvc.setReviewStatus(first!.id, "approved");
      expect(await send({ rating: 2, comment: " mine ", visitorId: one.toUpperCase() })).toBe("approved");
      expect((await rows()).map((r) => r.rating).sort()).toEqual([2, 4]);
      expect(await send({ rating: 2, comment: "other words", visitorId: one })).toBe("pending");
      expect(await rows()).toHaveLength(2);

      // Without an id the address alone decides, apart from the browsers that sent one.
      await send({ rating: 3 });
      expect((await post("rated", { rating: 5, visitorId: "33333333-3333-4333-8333-333333333333" }, "10.9.2.1")).status).toBe(429);
      await getDb().delete(schema.rateLimitEvents);
      await send({ rating: 1 });
      expect((await rows()).map((r) => r.rating).sort()).toEqual([1, 2, 4]);
      expect((await post("rated", { rating: 5, visitorId: "nope" }, "10.9.2.2")).status).toBe(400);
    });

    it("approves words at once when the owner allows it, and keeps unknown addresses apart", async () => {
      await cut("unrated");
      await updateSetting("reviews", { enabled: true, autoApprove: true });
      expect((await (await post("unrated", { rating: 5, comment: "hi" })).json()).data.status).toBe("approved");
      vi.stubEnv("TRUST_PROXY_HEADERS", "");
      await post("unrated", { rating: 1 });
      await post("unrated", { rating: 2 });
      vi.stubEnv("TRUST_PROXY_HEADERS", "1");
      expect(await rows()).toHaveLength(3);
    });

    it("refuses bad origin, bad input, honeypot, drafts, off and a sixth try", async () => {
      await cut("unseen", "draft");
      expect((await post("rated", { rating: 5 }, "10.9.1.1", "https://evil.example")).status).toBe(403);
      const bad = await post("rated", { rating: 9 });
      expect([bad.status, await bad.json()]).toEqual([400, { ok: false, error: expect.any(String), field: "rating" }]);
      const trap = await post("rated", { rating: 5, website: "http://spam" });
      expect(await trap.json()).toEqual({ ok: true, data: { status: "pending" } });
      expect((await post("unseen", { rating: 5 })).status).toBe(404);
      expect((await get("unseen")).status).toBe(404);
      expect((await get("no-such-cut")).status).toBe(404);
      expect(await rows()).toEqual([]);

      for (let i = 0; i < 5; i++) expect((await post("rated", { rating: 5 }, "10.9.1.2")).status).toBe(200);
      const limited = await post("rated", { rating: 5 }, "10.9.1.2");
      expect([limited.status, limited.headers.has("Retry-After")]).toEqual([429, true]);

      await updateSetting("reviews", { enabled: false, autoApprove: false });
      expect((await post("rated", { rating: 5 }, "10.9.1.3")).status).toBe(403);
      expect((await get("rated")).data).toEqual({ enabled: false, average: null, count: 0, reviews: [] });
      expect((await getHomeContent()).portfolio.items.every((i) => i.rating === null)).toBe(true);
    });
  });

  describe("two moods pictures", () => {
    const publicGrade = async () => (await getHomeContent()).grade;
    const set = (beforeId: string | null, afterId: string | null, baseUpdatedAt?: string | null) =>
      siteMediaSvc.updateGrade({ beforeId, afterId, baseUpdatedAt });
    const ids = async () => {
      const { before, after } = await siteMediaSvc.getGradeSettings();
      return [before?.id ?? null, after?.id ?? null];
    };

    it("starts as the built-in pair", async () => {
      expect(await siteMediaSvc.getGradeSettings()).toEqual({ before: null, after: null, updatedAt: null });
      expect(await publicGrade()).toBeNull();
      expect(defaultHomeContent().grade).toBeNull();
    });

    it("shows the owner's pictures only as a pair, and leaves no files behind", async () => {
      const before = await upload("grade-picture");
      await set(before.id, null);
      expect(await publicGrade()).toBeNull();
      const after = await upload("grade-picture");
      await set(before.id, after.id);
      const shown = (await publicGrade())!;
      expect(shown.before).toMatchObject({ width: 40, height: 30 });
      expect(shown.before.url).toContain("/grade/");
      expect(shown.after.url).not.toBe(shown.before.url);
      await expectKept(before, after);

      const newer = await upload("grade-picture");
      await set(before.id, newer.id);
      await expectGone(after);
      await expectKept(before, newer);

      await set(null, newer.id);
      await expectGone(before);
      expect(await publicGrade()).toBeNull();
      await set(null, null);
      await expectGone(newer);
      expect(await ids()).toEqual([null, null]);
    });

    it("takes only ready, unused pictures of its own purpose, and not one twice or swapped", async () => {
      const wrong = await upload("hero-picture");
      await expect(set(wrong.id, null)).rejects.toEqual(rejection(422, "invalid_asset"));
      const [a, b] = [await upload("grade-picture"), await upload("grade-picture")];
      await expect(set(a.id, a.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      await set(a.id, b.id);
      await expect(set(b.id, a.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      expect(await ids()).toEqual([a.id, b.id]);
      expect((await assetsSvc.getAsset(b.id)).usage).toEqual([
        { type: "site-grade", entityId: "grade-after", title: "Two moods: After", adminPath: "/admin/settings?tab=grade" },
      ]);
      await expect(assetsSvc.deleteAsset(b.id)).rejects.toEqual(rejection(409, "asset_in_use"));
      await set(null, null);
      await expectGone(a, b);
      await assetsSvc.deleteAsset(wrong.id);
    });

    it("refuses a save from a copy that is out of date, deleting nothing", async () => {
      await getDb().delete(schema.siteMedia);
      const first = await set(null, null, null);
      await expect(set(null, null, null)).rejects.toEqual(rejection(409, "conflict"));
      const file = await upload("grade-picture");
      const tabA = await set(file.id, null, first.updatedAt);
      await expect(set(null, null, first.updatedAt)).rejects.toEqual(rejection(409, "conflict"));
      await expectKept(file);
      await set(null, null, tabA.updatedAt);
      await expectGone(file);
    });

    it("counts a broken file as none, so the built-in pair returns", async () => {
      const [a, b] = [await upload("grade-picture"), await upload("grade-picture")];
      await set(a.id, b.id);
      await getDb().update(schema.mediaAssets).set({ brokenAt: new Date() }).where(eq(schema.mediaAssets.id, a.id));
      expect(await publicGrade()).toBeNull();
      expect(await ids()).toEqual([null, b.id]);
      await set(null, null);
      await expectGone(a, b);
    });
  });

  describe("about picture", () => {
    const publicAbout = async () => (await getHomeContent()).about;
    const set = (assetId: string | null, baseUpdatedAt?: string | null) => siteMediaSvc.updateAbout({ assetId, baseUpdatedAt });

    it("starts as the built-in picture, then sets, replaces and removes without orphans", async () => {
      expect(await siteMediaSvc.getAboutSettings()).toEqual({ asset: null, updatedAt: null });
      expect(await publicAbout()).toBeNull();
      expect(defaultHomeContent().about).toBeNull();

      const first = await upload("about-picture");
      const saved = await set(first.id, null);
      expect(saved.asset?.id).toBe(first.id);
      expect(await publicAbout()).toMatchObject({ width: 40, height: 30 });
      expect((await publicAbout())?.url).toContain("/about/");
      expect((await assetsSvc.getAsset(first.id)).usage).toEqual([
        { type: "site-about", entityId: "about", title: "About picture", adminPath: "/admin/settings?tab=about" },
      ]);
      await expect(assetsSvc.deleteAsset(first.id)).rejects.toEqual(rejection(409, "asset_in_use"));

      const second = await upload("about-picture");
      await expect(set(second.id, null)).rejects.toEqual(rejection(409, "conflict"));
      await set(second.id, saved.updatedAt);
      await expectGone(first);
      await expectKept(second);

      await set(null);
      await expectGone(second);
      expect(await publicAbout()).toBeNull();
    });

    it("takes only a picture of its own purpose, and drops a broken one from the page", async () => {
      const wrong = await upload("hero-picture");
      await expect(set(wrong.id)).rejects.toEqual(rejection(422, "invalid_asset"));
      await assetsSvc.deleteAsset(wrong.id);
      const file = await upload("about-picture");
      await set(file.id);
      await getDb().update(schema.mediaAssets).set({ brokenAt: new Date() }).where(eq(schema.mediaAssets.id, file.id));
      expect(await publicAbout()).toBeNull();
      expect((await siteMediaSvc.getAboutSettings()).asset).toBeNull();
      await set(null);
      await expectGone(file);
    });
  });

  describe("when the database is unreachable", () => {
    const getters = [
      getHomeContent,
      getPublicSettings,
      getDownloadsIndex,
      getPublishedDownloadSlugs,
      () => getDownloadBySlug("anything"),
      getCachedHomeContent,
      getCachedPublicSettings,
      getCachedDownloadsIndex,
      getCachedPublishedDownloadSlugs,
      () => getCachedDownloadBySlug("anything"),
    ];
    const builtIn = () => {
      const perSet = [
        defaultHomeContent(),
        DEFAULT_SETTINGS,
        { categories: [], items: [] },
        [],
        null,
      ];
      return [...perSet, ...perSet];
    };
    const unreachable = async () => {
      await closeDb();
      vi.stubEnv("DATABASE_URL", "postgres://ka:ka@127.0.0.1:1/none");
    };

    afterAll(async () => {
      await closeDb();
      vi.stubEnv("DATABASE_URL", databaseUrl(database));
      vi.stubEnv("NEXT_PHASE", "");
    });

    it("serves the built-in content when none is configured", async () => {
      await closeDb();
      vi.stubEnv("DATABASE_URL", "");
      expect(await Promise.all(getters.map((get) => get()))).toEqual(builtIn());
    });

    it("falls back during a build, logging once", async () => {
      await unreachable();
      vi.stubEnv("NEXT_PHASE", "phase-production-build");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      for (const round of [1, 2]) {
        const results = [];
        for (const get of getters) results.push(await get());
        expect([round, results]).toEqual([round, builtIn()]);
      }
      expect(log.mock.calls.filter((c) => String(c[0]).includes("home failed"))).toHaveLength(1);
      log.mockRestore();
    });

    it("throws at run time, so the last good page survives", async () => {
      await unreachable();
      vi.stubEnv("NEXT_PHASE", "");
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      for (const get of getters) await expect(get()).rejects.toThrow();
      log.mockRestore();
    });
  });
});
