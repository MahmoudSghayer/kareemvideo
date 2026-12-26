// Run against a live server sharing this environment, seeded and with storage configured:
//   TEST_BASE_URL=http://localhost:3204 DATABASE_URL=... ADMIN_SETUP_TOKEN=... npx vitest run tests/http
// It resets the PIN and sessions, so it only runs against a local server and database.
import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const base = process.env.TEST_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const setupToken = process.env.ADMIN_SETUP_TOKEN;
const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
const enabled = Boolean(
  base && databaseUrl && setupToken && isLocal(base) && isLocal(databaseUrl),
);

const PIN = "639402-content";
const UNKNOWN = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
const run = randomBytes(3).toString("hex");

let cookie = "";

async function call(
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${base}${url}`, {
    method,
    redirect: "manual",
    headers: {
      origin: new URL(base as string).origin,
      cookie,
      "content-type": "application/json",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = response.headers.get("content-type")?.includes("application/json")
    ? await response.json().catch(() => null)
    : null;
  return { status: response.status, headers: response.headers, json };
}

async function ok(method: string, url: string, body?: unknown) {
  const res = await call(method, url, body);
  expect([method, url, res.status, res.json?.error]).toEqual([method, url, 200, undefined]);
  return res.json.data;
}

async function upload(purpose: string, filename: string) {
  const bytes = randomBytes(256);
  if (filename.endsWith(".png")) bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const created = await ok("POST", "/api/admin/uploads", {
    purpose,
    filename,
    contentType: "",
    size: bytes.length,
  });
  const put = await fetch(created.upload.url, {
    method: "PUT",
    headers: created.upload.headers,
    body: new Uint8Array(bytes),
  });
  expect(put.status).toBe(200);
  return (await ok("POST", `/api/admin/uploads/${created.asset.id}/complete`, {})).asset;
}

/** Every admin route added for content, read from disk so a new one cannot be forgotten. */
async function adminRoutes() {
  const root = path.join(process.cwd(), "app/api/admin");
  const files = (await readdir(root, { recursive: true }))
    .map((f) => f.split(path.sep).join("/"))
    .filter((f) => f.endsWith("route.ts") && !/^(auth|uploads|system)\//.test(f));
  const routes: [method: string, url: string][] = [];
  for (const file of files) {
    const source = await readFile(path.join(root, file), "utf8");
    const url = `/api/admin/${file.replace(/\/route\.ts$/, "")}`.replace(/\[\w+\]/g, UNKNOWN);
    for (const [, method] of source.matchAll(/export const (GET|POST|PATCH|PUT|DELETE)\b/g)) {
      routes.push([method as string, url]);
    }
  }
  return routes;
}

describe.skipIf(!enabled)("content HTTP contract", () => {
  const sql = enabled ? postgres(databaseUrl as string, { max: 1, onnotice: () => {} }) : null;
  const reset = async () => {
    await sql!`delete from login_attempts`;
    await sql!`delete from admin_devices`;
    await sql!`delete from admin_credentials`;
    await sql!`delete from admin_sessions`;
  };

  beforeAll(async () => {
    await reset();
    await sql!`delete from rate_limit_events`;
    const setup = await call("POST", "/api/admin/auth/setup", { setupToken, pin: PIN });
    expect(setup.status).toBe(200);
    const login = await call("POST", "/api/admin/auth/login", { pin: PIN });
    expect(login.status).toBe(200);
    cookie = login.headers
      .getSetCookie()
      .find((line) => line.startsWith("ka_session="))!
      .split(";")[0] as string;
  });
  afterAll(async () => {
    await reset();
    await sql!.end();
  });

  it("answers 401 without a session on every content route", async () => {
    const routes = await adminRoutes();
    expect(routes.length).toBeGreaterThanOrEqual(45);
    for (const [method, url] of routes) {
      for (const forged of ["", `ka_session=${"A".repeat(43)}`]) {
        const res = await call(method, url, method === "GET" ? undefined : {}, { cookie: forged });
        expect([method, url, res.status, res.json?.error.code]).toEqual([
          method,
          url,
          401,
          "unauthenticated",
        ]);
      }
    }
  });

  it("does not let a tab with an old copy undo another save", async () => {
    const opened = await ok("GET", "/api/admin/settings");
    const { general } = opened.settings;
    const baseVersion = opened.versions.general;
    expect((await ok("GET", "/api/admin/settings/texts")).versions).toEqual(opened.versions);

    const url = "/api/admin/settings/general";
    const a = await ok("PUT", url, {
      value: { ...general, showDownloadCounts: !general.showDownloadCounts },
      baseVersion,
    });
    expect(a.versions.general).not.toBe(baseVersion);
    const b = await call("PUT", url, { value: { ...general, seoTitle: "From tab B" }, baseVersion });
    expect([b.status, b.json.error]).toEqual([
      409,
      { code: "conflict", message: "This tab was changed somewhere else since you opened it." },
    ]);
    const now = await ok("GET", "/api/admin/settings");
    expect([now.settings, now.versions]).toEqual([a.settings, a.versions]);

    const notText = await call("PUT", url, { value: general, baseVersion: 1 });
    expect(notText.status).toBe(400);
    // Scripts that send no version write as before.
    await ok("PUT", url, { value: general });
  });

  it("refuses cross-origin writes on every content route", async () => {
    for (const [method, url] of await adminRoutes()) {
      if (method === "GET") continue;
      const res = await call(method, url, {}, { origin: "https://evil.example" });
      expect([method, url, res.status]).toEqual([method, url, 403]);
    }
  });

  it("reports validation errors by field", async () => {
    const res = await call("POST", "/api/admin/portfolio", {
      title: "",
      mediaType: "link",
      externalUrl: "javascript:alert(1)",
    });
    expect(res.status).toBe(400);
    expect(res.json.error).toMatchObject({
      code: "validation_error",
      fields: { title: [expect.any(String)], externalUrl: [expect.any(String)] },
    });
    expect((await call("GET", "/api/admin/assets?cursor=zzz")).status).toBe(400);
    expect((await call("GET", "/api/admin/portfolio/nope")).status).toBe(404);
  });

  it("hero picture", async () => {
    const url = "/api/admin/site-media/hero";
    for (const body of [{}, { visual: "rings", style: "cutout" }, { visual: "cube", style: "cutout", assetId: null }, { visual: "rings", style: "cutout", assetId: "nope" }]) {
      expect((await call("PUT", url, body)).status).toBe(400);
    }
    const asset = await upload("hero-picture", "me.png");
    await sql!`update media_assets set width = 40, height = 30 where id = ${asset.id}`;
    const { hero } = await ok("PUT", url, { visual: "picture", style: "framed", assetId: asset.id });
    expect([hero.visual, hero.style, hero.asset.id]).toEqual(["picture", "framed", asset.id]);
    expect((await ok("GET", url)).hero).toEqual(hero);
    expect((await call("DELETE", `/api/admin/assets/${asset.id}`)).status).toBe(409);
    const stale = await call("PUT", url, { visual: "picture", style: "cutout", assetId: null, baseUpdatedAt: null });
    expect([stale.status, stale.json.error]).toEqual([
      409,
      { code: "conflict", message: "This tab was changed somewhere else since you opened it." },
    ]);
    expect((await ok("GET", url)).hero).toEqual(hero);
    const removal = { visual: "picture", style: "cutout", assetId: null, baseUpdatedAt: hero.updatedAt };
    expect((await ok("PUT", url, removal)).hero.asset).toBeNull();
    expect((await call("DELETE", `/api/admin/assets/${asset.id}`)).status).toBe(404);
  });

  it("two moods pictures", async () => {
    const url = "/api/admin/site-media/grade";
    for (const body of [{}, { beforeId: null }, { beforeId: "nope", afterId: null }]) {
      expect((await call("PUT", url, body)).status).toBe(400);
    }
    const [before, after] = [await upload("grade-picture", "raw.png"), await upload("grade-picture", "done.png")];
    expect((await call("PUT", url, { beforeId: before.id, afterId: before.id })).status).toBe(400);
    await sql!`update media_assets set width = 40, height = 30 where id in (${before.id}, ${after.id})`;
    const { grade } = await ok("PUT", url, { beforeId: before.id, afterId: after.id });
    expect([grade.before.id, grade.after.id]).toEqual([before.id, after.id]);
    expect((await ok("GET", url)).grade).toEqual(grade);
    expect((await call("DELETE", `/api/admin/assets/${before.id}`)).status).toBe(409);
    const stale = await call("PUT", url, { beforeId: null, afterId: null, baseUpdatedAt: null });
    expect(stale.status).toBe(409);
    const removed = await ok("PUT", url, { beforeId: null, afterId: null, baseUpdatedAt: grade.updatedAt });
    expect([removed.grade.before, removed.grade.after]).toEqual([null, null]);
    expect((await call("DELETE", `/api/admin/assets/${after.id}`)).status).toBe(404);
  });

  it("about picture", async () => {
    const url = "/api/admin/site-media/about";
    for (const body of [{}, { assetId: "nope" }]) expect((await call("PUT", url, body)).status).toBe(400);
    const asset = await upload("about-picture", "me.png");
    await sql!`update media_assets set width = 40, height = 50 where id = ${asset.id}`;
    const { about } = await ok("PUT", url, { assetId: asset.id });
    expect(about.asset.id).toBe(asset.id);
    expect((await ok("GET", url)).about).toEqual(about);
    expect((await call("DELETE", `/api/admin/assets/${asset.id}`)).status).toBe(409);
    expect((await call("PUT", url, { assetId: null, baseUpdatedAt: null })).status).toBe(409);
    expect((await ok("PUT", url, { assetId: null, baseUpdatedAt: about.updatedAt })).about.asset).toBeNull();
    expect((await call("DELETE", `/api/admin/assets/${asset.id}`)).status).toBe(404);
  });

  it("categories", async () => {
    const { category } = await ok("POST", "/api/admin/categories", {
      scope: "portfolio",
      name: `Http ${run}`,
    });
    const listed = await ok("GET", "/api/admin/categories?scope=portfolio");
    expect(listed.categories.map((c: { id: string }) => c.id)).toContain(category.id);
    const patched = await ok("PATCH", `/api/admin/categories/${category.id}`, { nameAr: "فئة" });
    expect(patched.category.nameAr).toBe("فئة");
    await ok("POST", "/api/admin/categories/reorder", { scope: "portfolio", ids: [category.id] });
    expect(await ok("DELETE", `/api/admin/categories/${category.id}`)).toEqual({
      affectedItems: 0,
      unpublishedItems: 0,
    });
  });

  it("portfolio", async () => {
    const cover = await upload("cover", "c.png");
    const { item } = await ok("POST", "/api/admin/portfolio", {
      title: `Http ${run}`,
      mediaType: "link",
      externalUrl: "https://example.com",
      coverAssetId: cover.id,
      status: "published",
    });
    expect(item).toMatchObject({ hasPreview: true, status: "published" });
    const got = await ok("GET", `/api/admin/portfolio/${item.id}`);
    expect(got.item.cover.url).toBe(cover.url);
    const listed = await ok("GET", `/api/admin/portfolio?q=${run}&status=published`);
    expect(listed.items).toHaveLength(1);
    const patched = await ok("PATCH", `/api/admin/portfolio/${item.id}`, { coverAssetId: null });
    expect(patched.item.hasPreview).toBe(false);
    expect((await fetch(cover.url)).status).toBe(404);
    const missing = await ok("GET", "/api/admin/portfolio?missing=cover&categoryId=none");
    expect(missing.items.map((i: { id: string }) => i.id)).toContain(item.id);
    await ok("POST", "/api/admin/portfolio/reorder", { ids: [item.id] });
    const bulk = await ok("POST", "/api/admin/portfolio/bulk", {
      ids: [item.id],
      action: "unpublish",
    });
    expect(bulk).toEqual({ updated: 1, skipped: [] });
    await ok("DELETE", `/api/admin/portfolio/${item.id}`);
  });

  it("services and clients", async () => {
    const { service } = await ok("POST", "/api/admin/services", { title: run, description: "d" });
    await ok("PATCH", `/api/admin/services/${service.id}`, { isVisible: false });
    await ok("POST", "/api/admin/services/reorder", { ids: [service.id] });
    expect((await ok("GET", "/api/admin/services")).services.length).toBeGreaterThan(0);
    await ok("DELETE", `/api/admin/services/${service.id}`);

    const logo = await upload("client-logo", "l.png");
    const { client } = await ok("POST", "/api/admin/clients", { name: run, logoAssetId: logo.id });
    expect(client.logoUrl).toBe(logo.url);
    expect(client.logoStyle).toBe("mono");
    const patched = await ok("PATCH", `/api/admin/clients/${client.id}`, { wallHeight: 40, logoStyle: "original" });
    expect(patched.client.logoStyle).toBe("original");
    await ok("POST", "/api/admin/clients/reorder", { ids: [client.id] });
    expect((await ok("GET", "/api/admin/clients")).clients.length).toBeGreaterThan(0);
    await ok("DELETE", `/api/admin/clients/${client.id}`);
  });

  it("downloads and the public file route", async () => {
    const { category } = await ok("POST", "/api/admin/categories", {
      scope: "download",
      name: `Http ${run}`,
    });
    const { download } = await ok("POST", "/api/admin/downloads", {
      title: `Http Tool ${run}`,
      categoryId: category.id,
    });
    const id = download.id;
    const shot = await upload("screenshot", "s.png");
    await ok("PUT", `/api/admin/downloads/${id}/screenshots`, { assetIds: [shot.id] });
    let data = await ok("POST", `/api/admin/downloads/${id}/versions`, { version: "1.0" });
    const versionId = data.download.versions[0].id;
    const bin = await upload("download-file", `tool ${run}.zip`);
    data = await ok("POST", `/api/admin/download-versions/${versionId}/files`, { assetId: bin.id });
    const fileId = data.download.versions[0].files[0].id;
    await ok("POST", `/api/admin/download-versions/${versionId}/files/reorder`, { ids: [fileId] });
    await ok("PATCH", `/api/admin/download-versions/${versionId}`, { changelog: "first" });
    await ok("PATCH", `/api/admin/download-files/${fileId}`, { platform: "Windows" });

    const file = `/api/downloads/file/${fileId}`;
    const anonymous = (method = "GET") => call(method, file, undefined, { cookie: "" });
    expect((await anonymous()).status).toBe(404);
    await ok("PATCH", `/api/admin/downloads/${id}`, { status: "published" });

    const got = await anonymous();
    expect(got.status).toBe(302);
    expect(got.headers.get("cache-control")).toBe("no-store");
    expect(got.headers.get("x-robots-tag")).toBe("noindex");
    const served = await fetch(got.headers.get("location")!);
    expect(served.headers.get("content-disposition")).toBe(
      `attachment; filename="tool ${run}.zip"`,
    );
    expect((await anonymous("HEAD")).status).toBe(302);
    const after = await ok("GET", `/api/admin/downloads/${id}`);
    expect(after.download.downloadCount).toBe(1);
    expect(after.download.versions[0].files[0].downloadCount).toBe(1);

    await ok("PATCH", `/api/admin/categories/${category.id}`, { isVisible: false });
    expect((await anonymous()).status).toBe(404);
    await ok("PATCH", `/api/admin/categories/${category.id}`, { isVisible: true });

    const listed = await ok("GET", `/api/admin/downloads?q=${run}&categoryId=${category.id}`);
    expect(listed.downloads).toHaveLength(1);
    await ok("POST", "/api/admin/downloads/reorder", { ids: [id] });
    await ok("POST", "/api/admin/downloads/bulk", { ids: [id], action: "unpublish" });

    const redirect = await call("GET", `/api/admin/assets/${bin.id}/download`);
    expect(redirect.status).toBe(302);
    expect(redirect.headers.get("location")).toContain("X-Amz-Signature");
    const inUse = await call("DELETE", `/api/admin/assets/${bin.id}`);
    expect([inUse.status, inUse.json.error.code]).toEqual([409, "asset_in_use"]);
    expect(inUse.json.error.usage[0].type).toBe("download-file");

    await ok("DELETE", `/api/admin/download-files/${fileId}`);
    await ok("DELETE", `/api/admin/download-versions/${versionId}`);
    await ok("DELETE", `/api/admin/downloads/${id}`);
    await ok("DELETE", `/api/admin/categories/${category.id}`);
  });

  it("drops an unpublished download from the sitemap at once", async () => {
    const { download } = await ok("POST", "/api/admin/downloads", { title: `Map Tool ${run}` });
    const data = await ok("POST", `/api/admin/downloads/${download.id}/versions`, { version: "1" });
    const bin = await upload("download-file", `map ${run}.zip`);
    await ok("POST", `/api/admin/download-versions/${data.download.versions[0].id}/files`, {
      assetId: bin.id,
    });
    const listed = async () =>
      (await (await fetch(`${base}/sitemap.xml`)).text()).includes(`/downloads/${download.slug}<`);
    const set = (status: string) =>
      ok("PATCH", `/api/admin/downloads/${download.id}`, { status });

    await set("published");
    expect(await listed()).toBe(true);
    await set("draft");
    expect(await listed()).toBe(false);
    await set("published");
    expect(await listed()).toBe(true);
    await ok("DELETE", `/api/admin/downloads/${download.id}`);
    expect(await listed()).toBe(false);
  });

  it("shows a change on the prerendered home page at once", async () => {
    const title = `Built ${run}`;
    const home = async () => (await (await fetch(`${base}/`)).text()).includes(title);
    expect(await home()).toBe(false);
    const { service } = await ok("POST", "/api/admin/services", { title, description: "d" });
    expect(await home()).toBe(true);
    await ok("DELETE", `/api/admin/services/${service.id}`);
    expect(await home()).toBe(false);
  });

  it("takes a changed file off the public page in the same pass", async () => {
    const cover = await upload("cover", "t.png");
    const { item } = await ok("POST", "/api/admin/portfolio", {
      title: `Tampered ${run}`,
      mediaType: "link",
      externalUrl: "https://example.com",
      coverAssetId: cover.id,
      status: "published",
    });
    const shows = async () => (await (await fetch(`${base}/`)).text()).includes(cover.url);
    expect(await shows()).toBe(true);
    // As if the upload link had been used to write something else, and had since expired.
    await sql!`update media_assets set etag = '"different"',
      link_expires_at = now() - interval '2 hours' where id = ${cover.id}`;
    await sql!`delete from site_settings where key = '_housekeeping'`;
    const result = await ok("POST", "/api/admin/system/housekeeping");
    expect(result.changed).toBeGreaterThanOrEqual(0);
    expect(await shows()).toBe(false);
    await ok("DELETE", `/api/admin/portfolio/${item.id}`);
  });

  it("shows no trace of links the owner emptied", async () => {
    const { settings } = await ok("GET", "/api/admin/settings");
    const put = (key: string, value: unknown) =>
      ok("PUT", `/api/admin/settings/${key}`, { value });
    await put("social", Object.fromEntries(Object.keys(settings.social).map((k) => [k, ""])));
    await put("general", { ...settings.general, behanceProfileUrl: "" });
    try {
      const html = await (await fetch(`${base}/`)).text();
      for (const trace of ['href=""', "mailto:", "wa.me", "contact:email", ">undefined<"]) {
        expect([trace, html.includes(trace)]).toEqual([trace, false]);
      }
      for (const value of Object.values<string>(settings.social)) {
        expect([value, value !== "" && html.includes(`href="${value}"`)]).toEqual([value, false]);
      }
      expect(html).not.toContain(`href="${settings.general.behanceProfileUrl}"`);
      const ld = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)![1]!;
      const person = JSON.parse(ld);
      expect([person.email, "sameAs" in person]).toEqual([undefined, false]);
      // The form itself stays.
      expect(html).toContain('name="message"');
    } finally {
      await put("social", settings.social);
      await put("general", settings.general);
    }
  });

  it("cut reviews", async () => {
    const { item } = await ok("POST", "/api/admin/portfolio", { title: `Rated ${run}`, mediaType: "link", externalUrl: "https://example.com", status: "published" });
    const url = `/api/cuts/${item.slug}/reviews`;
    expect((await call("POST", url, { rating: 5, comment: "lovely" }, { cookie: "" })).json).toEqual({ ok: true, data: { status: "pending" } });
    const { items } = await ok("GET", `/api/admin/reviews?status=pending&cut=${item.id}`);
    expect(items).toHaveLength(1);
    expect((await ok("PATCH", `/api/admin/reviews/${items[0].id}`, { status: "approved" })).status).toBe("approved");
    expect((await call("GET", url, undefined, { cookie: "" })).json.data).toMatchObject({ enabled: true, average: 5, count: 1 });
    expect((await ok("GET", "/api/admin/stats/overview")).pendingReviews).toEqual(expect.any(Number));
    expect(await ok("POST", "/api/admin/reviews/bulk", { ids: [items[0].id], action: "delete" })).toEqual({ updated: 1, skipped: [] });
    await ok("DELETE", `/api/admin/portfolio/${item.id}`);
  });

  it("files, settings and stats", async () => {
    const loose = await upload("cover", "loose.png");
    const list = await ok("GET", "/api/admin/assets?usage=unused&limit=100");
    expect(list.assets.map((a: { id: string }) => a.id)).toContain(loose.id);
    expect((await ok("GET", `/api/admin/assets/${loose.id}`)).asset.usage).toEqual([]);
    await ok("DELETE", `/api/admin/assets/${loose.id}`);
    expect(await ok("POST", "/api/admin/assets/cleanup", { deleting: true })).toMatchObject({
      failed: 0,
      kept: 0,
    });

    const { settings } = await ok("GET", "/api/admin/settings");
    const saved = await ok("PUT", "/api/admin/settings/textOverrides", {
      value: { hero_l1: { en: run } },
    });
    expect(saved.settings.textOverrides).toEqual({ hero_l1: { en: run } });
    const texts = await ok("GET", "/api/admin/settings/texts");
    expect(texts.overrides).toEqual({ hero_l1: { en: run } });
    expect(texts.groups.length).toBeGreaterThan(5);
    await ok("PUT", "/api/admin/settings/textOverrides", { value: settings.textOverrides });

    const bad = await call("PUT", "/api/admin/settings/general", {
      value: { ...settings.general, seoTitle: "" },
    });
    expect(bad.json.error.fields["value.seoTitle"]).toHaveLength(1);
    expect((await call("PUT", "/api/admin/settings/_seeded", { value: 1 })).status).toBe(404);

    const stats = await ok("GET", "/api/admin/stats/overview");
    expect(stats.counts.portfolioLive).toBeGreaterThan(0);
    expect(stats.counts.downloadsLive).toEqual(expect.any(Number));
    expect(stats.downloads.byDay).toHaveLength(30);
  });
});
