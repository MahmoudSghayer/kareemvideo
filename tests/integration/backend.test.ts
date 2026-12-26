// Runs against a throwaway database created next to DATABASE_URL, so existing data is untouched.
// It writes to (and re-applies CORS on) the configured buckets, hence local services only.
import { createHash, randomBytes } from "node:crypto";
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as storageCors } from "@/app/api/admin/system/storage-cors/route";
import { markAttemptSuccess, reserveAttempt } from "@/lib/auth/rate-limit";
import { rateLimitSubject, takeRateLimit } from "@/lib/content/rate-limit";
import {
  createSession,
  findSession,
  listActiveSessions,
  revokeOtherSessions,
  revokeSession,
} from "@/lib/auth/session";
import {
  createDevice,
  deleteOtherDevices,
  findDeviceId,
  MAX_DEVICES,
  pruneDevices,
} from "@/lib/auth/devices";
import { deleteAsset, getAsset } from "@/lib/content/admin/assets";
import { changePin, login, resetPin, setupPin, signOutOthers } from "@/lib/auth/flows";
import { closeDb, getDb } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import * as schema from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { getStorageEnv } from "@/lib/env";
import {
  applyBucketCors,
  markAssetsDeleting,
  presignDownload,
  purgeDeletingAssets,
} from "@/lib/storage/assets";
import { getStorage } from "@/lib/storage/client";
import { POST as changePinRoute } from "@/app/api/admin/auth/change-pin/route";
import { POST as revokeOthersRoute } from "@/app/api/admin/auth/sessions/revoke-others/route";
import { GET as sessionStateRoute } from "@/app/api/admin/auth/session/route";
import { GET as sessionsRoute } from "@/app/api/admin/auth/sessions/route";
import { GET as healthRoute } from "@/app/api/admin/system/health/route";
import { GET as downloadRoute, HEAD as downloadHead } from "@/app/api/downloads/file/[fileId]/route";
import {
  claimCleanup,
  forgetCleanupAttempt,
  runDeferredCleanup,
  runHousekeeping,
  tombstoneStalePending,
} from "@/lib/content/admin/housekeeping";
import { checkStorage } from "@/lib/storage/health";
import { abortUpload, completeUpload, createUpload, signParts } from "@/lib/storage/uploads";

const MB = 1024 * 1024;
const baseUrl = process.env.DATABASE_URL;
const storageEnv = getStorageEnv();
const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
const enabled = Boolean(
  baseUrl && storageEnv && isLocal(baseUrl) && isLocal(storageEnv.endpoint),
);

async function errorOf(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error as { status?: number; code?: string };
  }
  throw new Error("Expected a rejection");
}

async function rowCounts() {
  const db = getDb();
  return {
    categories: await db.$count(schema.categories),
    items: await db.$count(schema.portfolioItems),
    services: await db.$count(schema.services),
    clients: await db.$count(schema.clients),
    settings: await db.$count(schema.siteSettings),
  };
}

/** The part list the browser would send, read back from storage. */
async function storedParts(assetId: string) {
  const row = (await assetRow(assetId))!;
  const { s3 } = getStorage();
  const bucket = row.bucket === "public" ? storageEnv!.publicBucket : storageEnv!.privateBucket;
  const page = await s3.send(
    new ListPartsCommand({ Bucket: bucket, Key: row.storageKey, UploadId: row.uploadId! }),
  );
  return (page.Parts ?? []).map((p) => ({ partNumber: p.PartNumber!, etag: p.ETag! }));
}

const assetRow = async (id: string) =>
  (await getDb().select().from(schema.mediaAssets).where(eq(schema.mediaAssets.id, id)))[0];

async function objectExists(bucket: string, key: string) {
  try {
    await getStorage().s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return true;
  } catch (error) {
    if ((error as Error).name === "NotFound") return false;
    throw error;
  }
}

/** A body that passes content sniffing as a PNG. */
const png = (length: number) => {
  const body = randomBytes(length);
  body.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].slice(0, length));
  return body;
};

async function uploadSingle(purpose: "cover" | "download-file", filename: string, body: Buffer) {
  const { asset, upload } = await createUpload({
    purpose,
    filename,
    contentType: "",
    size: body.length,
  });
  if (upload.mode !== "single") throw new Error("expected single");
  const put = await fetch(upload.url, {
    method: "PUT",
    headers: upload.headers,
    body: new Uint8Array(body),
  });
  expect(put.status).toBe(200);
  return { asset, upload };
}

// Outside a Next request there is nothing to revalidate; record that it was asked for.
const revalidated = vi.hoisted(() => [] as string[]);
vi.mock("next/cache", async (original) => ({
  ...(await original<typeof import("next/cache")>()),
  revalidateTag: (tag: string) => revalidated.push(tag),
}));

describe.skipIf(!enabled)("integration", () => {
  const database = `ka_it_${randomBytes(4).toString("hex")}`;
  const admin = enabled ? postgres(baseUrl as string, { max: 1, onnotice: () => {} }) : null;

  function stubTestEnv() {
    const url = new URL(baseUrl as string);
    url.pathname = `/${database}`;
    vi.stubEnv("DATABASE_URL", url.toString());
    vi.stubEnv("R2_KEY_PREFIX", database);
    vi.stubEnv("TRUST_PROXY_HEADERS", "1");
    vi.stubEnv("ADMIN_SETUP_TOKEN", "integration-setup-token-0123456789");
    return url;
  }

  beforeAll(async () => {
    await admin!.unsafe(`CREATE DATABASE ${database}`);
    const url = stubTestEnv();
    await runMigrations(url.toString());
    for (const Bucket of [storageEnv!.publicBucket, storageEnv!.privateBucket]) {
      try {
        await getStorage().s3.send(new CreateBucketCommand({ Bucket }));
      } catch (error) {
        if (!/BucketAlready/.test((error as Error).name)) throw error;
      }
    }
  });

  afterAll(async () => {
    const assets = await getDb().select().from(schema.mediaAssets);
    await getDb().delete(schema.downloads);
    await markAssetsDeleting(getDb(), assets.map((a) => a.id));
    await purgeDeletingAssets(1000);
    await closeDb();
    // Forcing fails on an autovacuum worker this role may not signal; a plain drop cancels it itself.
    await admin!
      .unsafe(`DROP DATABASE ${database}`)
      .catch(() => admin!.unsafe(`DROP DATABASE ${database} WITH (FORCE)`));
    await admin!.end();
    vi.unstubAllEnvs();
  });

  describe("migrations and seed", () => {
    it("can run twice without duplicating or resurrecting anything", async () => {
      expect(await seed()).toBe(true);
      const first = await rowCounts();
      expect(first).toEqual({ categories: 11, items: 8, services: 6, clients: 10, settings: 10 });

      await runMigrations(process.env.DATABASE_URL as string);
      expect(await seed()).toBe(false);
      expect(await rowCounts()).toEqual(first);

      await getDb().delete(schema.portfolioItems).where(eq(schema.portfolioItems.slug, "bmw"));
      expect(await seed()).toBe(false);
      expect((await rowCounts()).items).toBe(7);
    });
  });

  describe("sessions", () => {
    const origin = { ip: "10.0.0.1", userAgent: "vitest" };
    const age = (id: string, set: Record<string, unknown>) =>
      getDb().update(schema.adminSessions).set(set).where(eq(schema.adminSessions.id, id));

    it("stores only the token hash and validates the cookie value", async () => {
      const { token, session } = await createSession(origin);
      const [row] = await getDb()
        .select()
        .from(schema.adminSessions)
        .where(eq(schema.adminSessions.id, session.id));
      expect(row?.tokenHash).toHaveLength(64);
      expect(JSON.stringify(row)).not.toContain(token);
      expect((await findSession(token))?.id).toBe(session.id);
      expect(await findSession(`${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`)).toBeNull();
      expect(await findSession("short")).toBeNull();
    });

    it("expires on idle and on absolute lifetime, and can be revoked", async () => {
      const idle = await createSession(origin);
      await age(idle.session.id, { lastSeenAt: sql`now() - interval '25 hours'` });
      expect(await findSession(idle.token)).toBeNull();

      const old = await createSession(origin);
      await age(old.session.id, { expiresAt: sql`now() - interval '1 second'` });
      expect(await findSession(old.token)).toBeNull();

      const revoked = await createSession(origin);
      expect(await revokeSession(revoked.session.id)).toBe(1);
      expect(await findSession(revoked.token)).toBeNull();

      const [a, b] = [await createSession(origin), await createSession(origin)];
      await revokeOtherSessions(a.session.id);
      expect((await listActiveSessions()).map((s) => s.id)).toEqual([a.session.id]);
      expect(await findSession(b.token)).toBeNull();
    });

    it("touches last_seen_at at most every 5 minutes", async () => {
      const { token, session } = await createSession(origin);
      const seen = async () => (await findSession(token))!.lastSeenAt.getTime();
      await findSession(token);
      expect(await seen()).toBe(session.lastSeenAt.getTime());
      await age(session.id, { lastSeenAt: sql`now() - interval '6 minutes'` });
      await findSession(token);
      expect(await seen()).toBeGreaterThanOrEqual(session.lastSeenAt.getTime());
    });
  });

  describe("lockout", () => {
    beforeEach(async () => {
      await getDb().delete(schema.loginAttempts);
    });
    const fail = (ip: string, times: number) =>
      Array.from({ length: times }).reduce<Promise<unknown>>(
        (chain) => chain.then(() => reserveAttempt(ip, "login")),
        Promise.resolve(),
      );

    it("locks an IP on the 6th attempt without extending the lock", async () => {
      await fail("10.1.1.1", 5);
      const error = await errorOf(reserveAttempt("10.1.1.1", "login"));
      expect(error).toMatchObject({ status: 429, code: "locked" });
      await errorOf(reserveAttempt("10.1.1.1", "change-pin"));
      expect(await getDb().$count(schema.loginAttempts)).toBe(5);
      await expect(reserveAttempt("10.1.1.2", "login")).resolves.toBeDefined();

      await getDb()
        .update(schema.loginAttempts)
        .set({ createdAt: sql`now() - interval '16 minutes'` });
      await expect(reserveAttempt("10.1.1.1", "login")).resolves.toMatchObject({
        attemptsRemaining: 4,
      });
    });

    it("clears an IP's count after a success", async () => {
      await fail("10.2.2.2", 4);
      await markAttemptSuccess((await reserveAttempt("10.2.2.2", "login")).id);
      await expect(reserveAttempt("10.2.2.2", "login")).resolves.toMatchObject({
        attemptsRemaining: 4,
      });
    });

    it("locks logins globally after 20 failures, but not setup or a trusted device", async () => {
      const device = (await findDeviceId(await createDevice()))!;
      for (let ip = 0; ip < 4; ip++) await fail(`10.3.0.${ip}`, 5);
      expect(await errorOf(reserveAttempt("10.3.9.9", "login"))).toMatchObject({ status: 429 });
      await expect(reserveAttempt("10.3.9.9", "setup")).resolves.toMatchObject({
        attemptsRemaining: 4,
      });
      await expect(reserveAttempt("10.3.0.0", "login", device)).resolves.toMatchObject({
        attemptsRemaining: 4,
      });
    });

    it("limits setup per IP without touching the login counters", async () => {
      for (let i = 0; i < 5; i++) await reserveAttempt("10.6.6.6", "setup");
      expect(await errorOf(reserveAttempt("10.6.6.6", "setup"))).toMatchObject({ status: 429 });
      for (let ip = 0; ip < 6; ip++) {
        for (let i = 0; i < 5; i++) await reserveAttempt(`10.7.0.${ip}`, "setup");
      }
      await expect(reserveAttempt("10.6.6.6", "login")).resolves.toMatchObject({
        attemptsRemaining: 4,
      });
    });

    it("counts one IPv6 /64 as one address", async () => {
      for (let i = 1; i <= 5; i++) await reserveAttempt(`2001:db8:7:7::${i}`, "login", null);
      expect(await errorOf(reserveAttempt("2001:db8:7:7:ffff::9", "login", null))).toMatchObject({
        status: 429,
      });
      await expect(reserveAttempt("2001:db8:7:8::1", "login", null)).resolves.toBeDefined();
      expect(rateLimitSubject("2001:db8:7:7::1")).toBe(rateLimitSubject("2001:db8:7:7::2"));
    });

    it("never lets parallel guesses with a device cookie exceed 5, from any IP", async () => {
      const device = (await findDeviceId(await createDevice()))!;
      const results = await Promise.allSettled(
        Array.from({ length: 30 }, (_, i) => reserveAttempt(`10.8.0.${i}`, "login", device)),
      );
      expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(5);
    });

    it("never lets parallel guesses exceed the limit", async () => {
      const results = await Promise.allSettled(
        Array.from({ length: 30 }, () => reserveAttempt("10.4.4.4", "login")),
      );
      expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(5);
    });

    it("drives setup and login, and setup revokes earlier sessions", async () => {
      const origin = { ip: "10.5.5.5", userAgent: null };
      const token = "integration-setup-token-0123456789";
      expect(await errorOf(login("whatever-1", origin))).toMatchObject({ status: 409 });
      expect(await errorOf(setupPin(`${token}x`, "5829314076", origin))).toMatchObject({
        code: "invalid_setup_token",
      });
      expect(await errorOf(setupPin(token, "abcdefgh", origin))).toMatchObject({
        code: "pin_sequence",
      });
      const first = await setupPin(token, "5829314076", origin);
      const second = await login("5829314076", origin);
      expect(await findSession(second.token)).not.toBeNull();
      const recovered = await setupPin(token, "7741029385", origin);
      expect(await findSession(first.token)).toBeNull();
      expect(await findSession(second.token)).toBeNull();
      expect(await findSession(recovered.token)).not.toBeNull();
      expect(await errorOf(login("5829314076", origin))).toMatchObject({ code: "invalid_pin" });
    });
  });

  describe("trusted devices", () => {
    const origin = { ip: "10.9.0.1", userAgent: null };
    const count = () => getDb().$count(schema.adminDevices);
    beforeEach(async () => {
      await getDb().delete(schema.loginAttempts);
      await getDb().delete(schema.adminDevices);
      await resetPin("5829314076");
    });

    it("creates one on first login, reuses it, and stores only its hash", async () => {
      const first = await login("5829314076", origin);
      const again = await login("5829314076", origin, first.deviceToken);
      expect(again.deviceToken).toBe(first.deviceToken);
      expect(await count()).toBe(1);
      const [row] = await getDb().select().from(schema.adminDevices);
      expect(row?.tokenHash).toHaveLength(64);
      expect(JSON.stringify(row)).not.toContain(first.deviceToken);
      const unknown = await login("5829314076", origin, "A".repeat(43));
      expect(unknown.deviceToken).not.toBe("A".repeat(43));
      expect(await count()).toBe(2);
    });

    it("never works as a session", async () => {
      const { deviceToken } = await login("5829314076", origin);
      expect(await findSession(deviceToken)).toBeNull();
    });

    it("forgets devices on setup, and all others on change-pin and sign-out-others", async () => {
      const a = await login("5829314076", origin);
      const b = await login("5829314076", origin);
      const session = (await findSession(a.token))!;

      await signOutOthers(session, a.deviceToken);
      expect(await findDeviceId(a.deviceToken)).not.toBeNull();
      expect(await findDeviceId(b.deviceToken)).toBeNull();

      const c = await login("5829314076", origin);
      await changePin(session, "5829314076", "7741029385", origin.ip, a.deviceToken);
      expect(await findDeviceId(a.deviceToken)).not.toBeNull();
      expect(await findDeviceId(c.deviceToken)).toBeNull();

      const d = await setupPin("integration-setup-token-0123456789", "5829314076", origin);
      expect(await findDeviceId(a.deviceToken)).toBeNull();
      expect(await findDeviceId(d.deviceToken)).not.toBeNull();
      expect(await count()).toBe(1);
    });

    it.each([
      ["change-pin", changePinRoute, { currentPin: "5829314076", newPin: "7741029385" }],
      ["revoke-others", revokeOthersRoute, {}],
    ] as const)("replaces the current session on %s", async (_name, route, body) => {
      const mine = await login("5829314076", origin);
      const response = await route(
        new NextRequest("http://localhost/api/admin/auth", {
          method: "POST",
          headers: {
            host: "localhost",
            origin: "http://localhost",
            cookie: `ka_session=${mine.token}`,
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({}) },
      );
      expect(response.status).toBe(200);
      const next = response.headers
        .getSetCookie()
        .find((line) => line.startsWith("ka_session="))
        ?.split(";")[0]
        ?.split("=")[1];
      expect(next).toBeDefined();
      expect(next).not.toBe(mine.token);
      expect(await findSession(mine.token)).toBeNull();
      expect(await findSession(next!)).not.toBeNull();
      expect(await listActiveSessions()).toHaveLength(1);
    });

    it.each([
      ["keeps the old expiry without the code", revokeOthersRoute, {}, true],
      ["starts afresh with the code", changePinRoute,
        { currentPin: "5829314076", newPin: "7741029385" }, false],
    ] as const)("%s", async (_name, route, body, keeps) => {
      const mine = await login("5829314076", origin);
      const { id } = (await findSession(mine.token))!;
      await getDb()
        .update(schema.adminSessions)
        .set({ expiresAt: sql`now() + interval '1 hour'` })
        .where(eq(schema.adminSessions.id, id));
      const before = (await findSession(mine.token))!.expiresAt.getTime();
      const response = await route(
        new NextRequest("http://localhost/api/admin/auth", {
          method: "POST",
          headers: {
            host: "localhost",
            origin: "http://localhost",
            cookie: `ka_session=${mine.token}`,
          },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({}) },
      );
      const token = response.headers.getSetCookie()[0]!.split(";")[0]!.split("=")[1]!;
      const after = (await findSession(token))!.expiresAt.getTime();
      // The cookie lasts as long as the session does.
      const maxAge = Number(/Max-Age=(\d+)/.exec(response.headers.getSetCookie()[0]!)![1]);
      expect(Math.abs(maxAge * 1000 - (after - Date.now()))).toBeLessThan(60_000);
      if (keeps) expect(after).toBe(before);
      else expect(after - before).toBeGreaterThan(5 * 24 * 60 * 60 * 1000);
    });

    it("tells the sign-in page about a running lockout without counting a try", async () => {
      vi.stubEnv("TRUST_PROXY_HEADERS", "1");
      const ask = async (ip: string, cookie?: string) => {
        const response = await sessionStateRoute(
          new NextRequest("http://localhost/api/admin/auth/session", {
            headers: { host: "localhost", "x-forwarded-for": ip, ...(cookie ? { cookie } : {}) },
          }),
          { params: Promise.resolve({}) },
        );
        return (await response.json()).data;
      };
      const known = await login("5829314076", origin);
      expect(await ask("198.51.100.9")).not.toHaveProperty("retryAfterSeconds");
      for (let i = 0; i < 5; i++) {
        await errorOf(login("0000000000", { ip: "198.51.100.9", userAgent: null }));
      }
      const rows = () => getDb().$count(schema.loginAttempts);
      const counted = await rows();
      for (let i = 0; i < 3; i++) {
        const { retryAfterSeconds } = await ask("198.51.100.9");
        expect(retryAfterSeconds).toBeGreaterThan(14 * 60);
      }
      expect(await rows()).toBe(counted);
      expect(await ask("198.51.100.10")).not.toHaveProperty("retryAfterSeconds");
      expect(await ask("198.51.100.9", `ka_device=${known.deviceToken}`)).not.toHaveProperty(
        "retryAfterSeconds",
      );
      await getDb().delete(schema.loginAttempts);
    });

    it("keeps at most 20 and drops ones unused for 400 days", async () => {
      const oldest = await createDevice();
      await getDb()
        .update(schema.adminDevices)
        .set({ lastUsedAt: sql`now() - interval '1 day'` });
      for (let i = 0; i < MAX_DEVICES; i++) await createDevice();
      await pruneDevices();
      expect(await count()).toBe(MAX_DEVICES);
      expect(await findDeviceId(oldest)).toBeNull();

      await getDb()
        .update(schema.adminDevices)
        .set({ lastUsedAt: sql`now() - interval '401 days'` });
      await pruneDevices();
      expect(await count()).toBe(0);
      await deleteOtherDevices(null);
    });

    it("is cleared by a CLI reset together with every lockout", async () => {
      await login("5829314076", origin);
      for (let i = 0; i < 5; i++) await reserveAttempt(origin.ip, "login");
      expect(await errorOf(login("5829314076", origin))).toMatchObject({ status: 429 });
      await resetPin("6394027185");
      expect(await count()).toBe(0);
      await expect(login("6394027185", origin)).resolves.toBeDefined();
    });
  });

  describe("storage", () => {
    const { publicBucket, privateBucket } = storageEnv ?? { publicBucket: "", privateBucket: "" };

    it("passes the health check and accepts CORS rules", async () => {
      expect(await checkStorage()).toEqual({
        configured: true,
        publicBucket: { ok: true },
        privateBucket: { ok: true },
        publicUrl: { ok: true },
        presignedUpload: { ok: true },
      });
      await applyBucketCors(["http://localhost:3000"]);
    });

    it("completes a single upload and serves it publicly", async () => {
      const body = png(2048);
      const { asset } = await uploadSingle("cover", "غلاف (1) + #2.png", body);
      const done = await completeUpload(asset.id, { width: 10, height: 20 });
      expect(done.asset).toMatchObject({ status: "ready", width: 10, height: 20 });
      const served = await fetch(done.asset.url as string);
      expect(served.headers.get("content-type")).toBe("image/png");
      expect(Buffer.from(await served.arrayBuffer()).equals(body)).toBe(true);
      expect((await completeUpload(asset.id)).asset.status).toBe("ready");
      expect(await errorOf(abortUpload(asset.id))).toMatchObject({ status: 409 });
    });

    it("rejects a wrong-size PUT and cleans up the pending row", async () => {
      const { asset, upload } = await createUpload({
        purpose: "cover",
        filename: "a.png",
        contentType: "image/png",
        size: 100,
      });
      if (upload.mode !== "single") throw new Error("expected single");
      const lifetime = Date.parse(upload.expiresAt) - Date.now();
      expect(lifetime).toBeLessThanOrEqual(15 * 60_000);
      expect(lifetime).toBeGreaterThan(14 * 60_000);
      expect(new URL(upload.url).searchParams.get("X-Amz-Expires")).toBe("900");
      const put = await fetch(upload.url, {
        method: "PUT",
        headers: upload.headers,
        body: new Uint8Array(101),
      });
      expect(put.status).toBe(403);
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({
        status: 422,
        code: "upload_verification_failed",
      });
      expect(await assetRow(asset.id)).toBeUndefined();
    });

    it("deletes a stored object whose size does not match", async () => {
      const { asset } = await createUpload({
        purpose: "cover",
        filename: "a.png",
        contentType: "image/png",
        size: 100,
      });
      const key = (await assetRow(asset.id))!.storageKey;
      await getStorage().s3.send(
        new PutObjectCommand({ Bucket: publicBucket, Key: key, Body: Buffer.alloc(150) }),
      );
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({ status: 422 });
      expect(await objectExists(publicBucket, key)).toBe(false);
      expect(await assetRow(asset.id)).toBeUndefined();
    });

    it("rejects public files whose bytes are not what the extension says", async () => {
      const { asset, upload } = await createUpload({
        purpose: "portfolio-image",
        filename: "photo.jpg",
        contentType: "image/jpeg",
        size: 26,
      });
      if (upload.mode !== "single") throw new Error("expected single");
      const put = await fetch(upload.url, {
        method: "PUT",
        headers: upload.headers,
        body: "just a text file, not jpeg",
      });
      expect(put.status).toBe(200);
      const key = (await assetRow(asset.id))!.storageKey;
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({
        status: 422,
        code: "upload_verification_failed",
      });
      expect(await objectExists(publicBucket, key)).toBe(false);
      expect(await assetRow(asset.id)).toBeUndefined();
    });

    it("does not sniff private download files", async () => {
      const { asset } = await uploadSingle("download-file", "n.jpg", Buffer.from("not a jpeg"));
      expect((await completeUpload(asset.id)).asset.status).toBe("ready");
    });

    it("answers cors_not_permitted when the token cannot change bucket settings", async () => {
      const { token } = await createSession({ ip: "10.0.0.9", userAgent: null });
      const denied = Object.assign(new Error("Access Denied"), { name: "AccessDenied" });
      const send = vi.spyOn(getStorage().s3, "send").mockRejectedValue(denied as never);
      const response = await storageCors(
        new NextRequest("http://localhost/api/admin/system/storage-cors", {
          method: "POST",
          headers: {
            host: "localhost",
            origin: "http://localhost",
            cookie: `ka_session=${token}`,
          },
          body: "{}",
        }),
        { params: Promise.resolve({}) },
      );
      send.mockRestore();
      expect(response.status).toBe(502);
      expect((await response.json()).error).toMatchObject({
        code: "cors_not_permitted",
        corsRules: [{ AllowedOrigins: ["http://localhost"] }],
      });
    });

    async function corsRequest(origins?: string[]) {
      const { token } = await createSession({ ip: "10.0.0.7", userAgent: null });
      const send = vi.spyOn(getStorage().s3, "send").mockImplementation((async () => ({})) as never);
      const response = await storageCors(
        new NextRequest("http://localhost/api/admin/system/storage-cors", {
          method: "POST",
          headers: { host: "localhost", origin: "http://localhost", cookie: `ka_session=${token}` },
          body: JSON.stringify({ origins }),
        }),
        { params: Promise.resolve({}) },
      );
      const sent = [...send.mock.calls];
      send.mockRestore();
      return { response, sent };
    }

    it.each([
      ["the request's own origin by default", undefined, ["http://localhost"]],
      ["the site's address", ["https://kareem.video/"], ["https://kareem.video"]],
    ])("sets the storage CORS rule for %s", async (_name, origins, expected) => {
      const { response, sent } = await corsRequest(origins);
      expect((await response.json()).data).toEqual({ origins: expected });
      expect(sent.length).toBeGreaterThan(0);
    });

    it.each(["https://evil.example", "http://kareem.video", "https://kareem.video.evil.example"])(
      "refuses to open the buckets to %s",
      async (origin) => {
        const { response, sent } = await corsRequest(["http://localhost", origin]);
        expect(response.status).toBe(400);
        expect((await response.json()).error).toMatchObject({ code: "origin_not_allowed" });
        expect(sent).toHaveLength(0);
      },
    );

    it("completes a multipart upload and serves it only through a presigned URL", async () => {
      const body = randomBytes(65 * MB);
      const { asset, upload } = await createUpload({
        purpose: "download-file",
        filename: "أداة pack.zip",
        contentType: "application/zip",
        size: body.length,
      });
      if (upload.mode !== "multipart") throw new Error("expected multipart");
      expect(Date.parse(upload.expiresAt) - Date.now()).toBeGreaterThan(59 * 60_000);
      expect(upload).toMatchObject({ partSize: 16 * MB, partCount: 5 });
      const { parts } = await signParts(asset.id, [1, 2, 3, 4, 5]);
      for (const part of parts) {
        const start = (part.partNumber - 1) * upload.partSize;
        const chunk = new Uint8Array(body.subarray(start, start + part.size));
        expect((await fetch(part.url, { method: "PUT", body: chunk })).status).toBe(200);
      }
      const etags = await storedParts(asset.id);
      const [done, again] = await Promise.all([
        completeUpload(asset.id, undefined, etags),
        completeUpload(asset.id, undefined, etags),
      ]);
      expect(done.asset).toMatchObject({ status: "ready", url: null, sizeBytes: body.length });
      expect(again.asset.status).toBe("ready");

      const row = (await assetRow(asset.id))!;
      expect(row.uploadId).toBeNull();
      const response = await fetch(await presignDownload(row));
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/octet-stream");
      expect(response.headers.get("content-disposition")).toContain("attachment;");
      expect(response.headers.get("content-disposition")).toContain("filename*=UTF-8''%D8");
      expect(Buffer.from(await response.arrayBuffer()).equals(body)).toBe(true);
      const anonymous = `${storageEnv!.endpoint}/${privateBucket}/${encodeURI(row.storageKey)}`;
      expect((await fetch(anonymous)).status).toBe(403);
    });

    it("refuses an incomplete multipart upload and leaves it for the client to abort", async () => {
      const { asset } = await createUpload({
        purpose: "download-file",
        filename: "b.zip",
        contentType: "",
        size: 65 * MB,
      });
      const { parts } = await signParts(asset.id, [1, 5]);
      const wrong = await fetch(parts[1]!.url, { method: "PUT", body: new Uint8Array(10) });
      expect(wrong.status).toBe(403);
      expect(await errorOf(signParts(asset.id, [6]))).toMatchObject({ status: 400 });
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({ status: 422 });
      expect((await assetRow(asset.id))!.status).toBe("pending");
      await abortUpload(asset.id);
      expect(await assetRow(asset.id)).toBeUndefined();
    });

    /** A multipart upload with every part stored: the smallest storage accepts. */
    async function twoParts() {
      const { asset } = await createUpload({
        purpose: "download-file",
        filename: "two.zip",
        contentType: "",
        size: 65 * MB,
      });
      await getDb()
        .update(schema.mediaAssets)
        .set({ sizeBytes: 5 * MB + 1, partSize: 5 * MB, partCount: 2 })
        .where(eq(schema.mediaAssets.id, asset.id));
      for (const part of (await signParts(asset.id, [1, 2])).parts) {
        await fetch(part.url, { method: "PUT", body: new Uint8Array(part.size) });
      }
      return { id: asset.id, etags: await storedParts(asset.id) };
    }

    // What storage answers while another instance is assembling the file, or has not shown it yet.
    it.each([
      ["lists no parts", ListPartsCommand, async () => ({ Parts: [] })],
      [
        "has no object yet",
        HeadObjectCommand,
        async () => Promise.reject(Object.assign(new Error("x"), { name: "NotFound" })),
      ],
    ] as const)("keeps the upload when storage %s", async (_name, Command, answer) => {
      const { id, etags } = await twoParts();
      const s3 = getStorage().s3;
      const real = s3.send.bind(s3) as (command: unknown) => Promise<object>;
      const send = vi.spyOn(s3, "send").mockImplementation((async (command: unknown) =>
        command instanceof Command ? answer() : real(command)) as never);
      expect(await errorOf(completeUpload(id, undefined, etags))).toMatchObject({ status: 422 });
      send.mockRestore();
      expect((await assetRow(id))!.status).toBe("pending");
      expect((await completeUpload(id, undefined, etags)).asset.status).toBe("ready");
    });

    it("lets parallel completes of one upload take turns", async () => {
      const { id, etags } = await twoParts();
      const send = vi.spyOn(getStorage().s3, "send");
      const results = await Promise.all(
        Array.from({ length: 8 }, () => completeUpload(id, undefined, etags)),
      );
      expect(results.map((r) => r.asset.status)).toEqual(Array(8).fill("ready"));
      expect(send.mock.calls.filter(([c]) => c instanceof ListPartsCommand)).toHaveLength(1);
      send.mockRestore();
    });

    it("purges tombstones but never an object that is still referenced", async () => {
      const { asset } = await uploadSingle("download-file", "c.zip", randomBytes(64));
      await completeUpload(asset.id);
      const key = (await assetRow(asset.id))!.storageKey;
      const db = getDb();
      const [download] = await db
        .insert(schema.downloads)
        .values({ slug: "t", title: "t" })
        .returning();
      const [version] = await db
        .insert(schema.downloadVersions)
        .values({ downloadId: download!.id, version: "1" })
        .returning();
      await db
        .insert(schema.downloadFiles)
        .values({ versionId: version!.id, assetId: asset.id });

      await db.transaction((tx) => markAssetsDeleting(tx, [asset.id]));
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      expect(await purgeDeletingAssets()).toEqual({ purged: 0, failed: 1 });
      quiet.mockRestore();
      expect(await objectExists(privateBucket, key)).toBe(true);
      expect((await assetRow(asset.id))?.status).toBe("deleting");

      await db.delete(schema.downloads).where(eq(schema.downloads.id, download!.id));
      expect(await purgeDeletingAssets()).toEqual({ purged: 1, failed: 0 });
      expect(await objectExists(privateBucket, key)).toBe(false);
      expect(await assetRow(asset.id)).toBeUndefined();
      expect(await purgeDeletingAssets()).toEqual({ purged: 0, failed: 0 });
    });

    it("aborts uploads and cleans up stale pending ones", async () => {
      const start = () =>
        createUpload({ purpose: "cover", filename: "d.png", contentType: "", size: 5 });
      const aborted = (await start()).asset;
      await abortUpload(aborted.id);
      expect(await assetRow(aborted.id)).toBeUndefined();
      await abortUpload(aborted.id);

      const stale = (await start()).asset;
      const fresh = (await start()).asset;
      await getDb()
        .update(schema.mediaAssets)
        .set({ createdAt: sql`now() - interval '25 hours'` })
        .where(eq(schema.mediaAssets.id, stale.id));
      const tombstoned = await tombstoneStalePending(10);
      expect(tombstoned).toEqual([stale.id]);
      expect(await purgeDeletingAssets(1, tombstoned)).toEqual({ purged: 1, failed: 0 });
      expect(await assetRow(stale.id)).toBeUndefined();
      expect(await assetRow(fresh.id)).toBeDefined();
    });
  });

  describe("upload links cannot change what was verified", () => {
    const { publicBucket, privateBucket } = storageEnv ?? { publicBucket: "", privateBucket: "" };
    const hour = sql`now() - interval '2 hours'`;
    const put = (url: string, headers: Record<string, string>, body: Uint8Array | string) =>
      fetch(url, { method: "PUT", headers, body: body as BodyInit });
    const single = async (size: number, purpose: "cover" | "download-file" = "cover") => {
      const created = await createUpload({
        purpose,
        filename: purpose === "cover" ? "a.png" : "tool.zip",
        contentType: "",
        size,
      });
      if (created.upload.mode !== "single") throw new Error("expected single");
      return { asset: created.asset, upload: created.upload };
    };
    const read = async (Bucket: string, Key: string) =>
      Buffer.from(
        await (await getStorage().s3.send(new GetObjectCommand({ Bucket, Key }))).Body!
          .transformToByteArray(),
      );
    const overwrite = (Bucket: string, Key: string, Body: Buffer) =>
      getStorage().s3.send(new PutObjectCommand({ Bucket, Key, Body }));
    const resetHousekeeping = () =>
      getDb().delete(schema.siteSettings).where(eq(schema.siteSettings.key, "_housekeeping"));
    const expireLink = (id: string) =>
      getDb()
        .update(schema.mediaAssets)
        .set({ linkExpiresAt: hour })
        .where(eq(schema.mediaAssets.id, id));
    async function publish(assetId: string) {
      const db = getDb();
      const slug = `h-${randomBytes(4).toString("hex")}`;
      const [download] = await db
        .insert(schema.downloads)
        .values({ slug, title: slug, status: "published" })
        .returning();
      const [version] = await db
        .insert(schema.downloadVersions)
        .values({ downloadId: download!.id, version: "1" })
        .returning();
      const [file] = await db
        .insert(schema.downloadFiles)
        .values({ versionId: version!.id, assetId })
        .returning();
      return file!.id;
    }
    const visit = (fileId: string) =>
      downloadRoute(new NextRequest(`http://localhost/api/downloads/file/${fileId}`), {
        params: Promise.resolve({ fileId }),
      });

    it("signs create-once into single upload links", async () => {
      const body = png(64);
      const { asset, upload } = await single(64);
      expect(upload.headers["If-None-Match"]).toBe("*");
      const without = { "Content-Type": "image/png" };
      expect((await put(upload.url, without, body)).status).toBe(403);
      expect((await put(upload.url, upload.headers, body)).status).toBe(200);
      await completeUpload(asset.id);
      expect((await put(upload.url, upload.headers, png(64))).status).toBe(412);
      const key = (await assetRow(asset.id))!.storageKey;
      expect((await read(publicBucket, key)).equals(body)).toBe(true);
    });

    it.each([
      ["Content-Encoding", "gzip"],
      ["Content-Disposition", "inline"],
    ])("rejects an object stored with an unsigned %s header", async (header, value) => {
      const { asset, upload } = await single(64);
      const key = (await assetRow(asset.id))!.storageKey;
      expect((await put(upload.url, { ...upload.headers, [header]: value }, png(64))).status).toBe(
        200,
      );
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({
        status: 422,
        code: "upload_headers_mismatch",
      });
      expect(await assetRow(asset.id)).toBeUndefined();
      expect(await objectExists(publicBucket, key)).toBe(false);
    });

    it("accepts no Cache-Control but the one the server signed", async () => {
      const { asset, upload } = await single(64);
      const changed = { ...upload.headers, "Cache-Control": "max-age=31536000" };
      expect((await put(upload.url, changed, png(64))).status).toBe(403);
      const key = (await assetRow(asset.id))!.storageKey;
      await getStorage().s3.send(
        new PutObjectCommand({
          Bucket: publicBucket,
          Key: key,
          Body: png(64),
          CacheControl: "max-age=31536000",
        }),
      );
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({ status: 422 });
      expect(await objectExists(publicBucket, key)).toBe(false);
    });

    /** What storage holds after writing the object with these headers, bypassing the link. */
    async function storedWith(headers: { CacheControl?: string; ContentDisposition?: string }) {
      const { asset } = await single(64);
      const key = (await assetRow(asset.id))!.storageKey;
      await getStorage().s3.send(
        new PutObjectCommand({ Bucket: publicBucket, Key: key, Body: png(64), ...headers }),
      );
      return { asset, key };
    }

    it("accepts no Cache-Control at all", async () => {
      const { asset } = await storedWith({});
      expect((await completeUpload(asset.id)).asset.status).toBe("ready");
    });

    // Simulated: what a provider might report for the value it was sent.
    it.each(["Public , Max-Age = 14400", "public,max-age=14400 "])(
      "accepts a Cache-Control reported as %j",
      async (reported) => {
        const { asset } = await storedWith({});
        const s3 = getStorage().s3;
        const real = s3.send.bind(s3) as (command: unknown) => Promise<object>;
        const send = vi.spyOn(s3, "send").mockImplementation((async (command: unknown) => {
          const output = await real(command);
          return command instanceof HeadObjectCommand
            ? { ...output, CacheControl: reported }
            : output;
        }) as never);
        expect((await completeUpload(asset.id)).asset.status).toBe("ready");
        send.mockRestore();
      },
    );

    it.each([
      ["Cache-Control", { CacheControl: "max-age=31536000" }],
      ["Content-Disposition", { ContentDisposition: "inline" }],
    ])("says and logs which header differed (%s)", async (name, headers) => {
      const { asset, key } = await storedWith(headers);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const error = (await errorOf(completeUpload(asset.id))) as Error & { code?: string };
      const logged = log.mock.calls.flat().join(" ");
      log.mockRestore();
      expect(error.code).toBe("upload_headers_mismatch");
      expect(error.message).toContain("storage service stored different headers than were requested");
      expect(error.message).toContain(name);
      expect(logged).toContain(name);
      expect(logged).toContain(Object.values(headers)[0]);
      expect(logged).toContain(name === "Cache-Control" ? "public, max-age=14400" : "(none)");
      expect(await objectExists(publicBucket, key)).toBe(false);
      expect(await assetRow(asset.id)).toBeUndefined();
    });

    async function multipart() {
      const { asset, upload } = await createUpload({
        purpose: "download-file",
        filename: "big.zip",
        contentType: "",
        size: 65 * MB,
      });
      if (upload.mode !== "multipart") throw new Error("expected multipart");
      const { parts } = await signParts(asset.id, [1, 2, 3, 4, 5]);
      const etags = [];
      for (const part of parts) {
        const response = await fetch(part.url, {
          method: "PUT",
          body: new Uint8Array(part.size).fill(65),
        });
        etags.push({ partNumber: part.partNumber, etag: response.headers.get("etag")! });
      }
      return { asset, parts, etags };
    }

    it("fails an upload whose part was replaced after the browser sent it", async () => {
      const { asset, parts, etags } = await multipart();
      const replay = new Uint8Array(parts[0]!.size).fill(90);
      expect((await fetch(parts[0]!.url, { method: "PUT", body: replay })).status).toBe(200);
      expect(await errorOf(completeUpload(asset.id, undefined, etags))).toMatchObject({
        status: 422,
        code: "upload_verification_failed",
      });
      expect(await assetRow(asset.id)).toBeUndefined();
    });

    it("requires the part ETags of a multipart upload, and keeps it open without them", async () => {
      const { asset, etags } = await multipart();
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({
        status: 400,
        code: "validation_error",
      });
      expect((await assetRow(asset.id))?.status).toBe("pending");
      expect((await completeUpload(asset.id, undefined, etags)).asset.status).toBe("ready");
    });

    it("refuses to serve a download whose stored object changed", async () => {
      const { asset, upload } = await single(32, "download-file");
      await put(upload.url, upload.headers, Buffer.alloc(32, "a"));
      await completeUpload(asset.id);
      const row = (await assetRow(asset.id))!;
      expect(row.etag).toBeTruthy();
      const fileId = await publish(asset.id);
      const redirect = await visit(fileId);
      expect(redirect.status).toBe(302);
      // The stored object says `public`; a private download must not be kept by any cache.
      const served = await fetch(redirect.headers.get("location")!);
      expect(served.headers.get("cache-control")).toBe("private, no-store");

      await overwrite(privateBucket, row.storageKey, Buffer.alloc(32, "b"));
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      const refused = await visit(fileId);
      expect(quiet).toHaveBeenCalled();
      expect(refused.status).toBe(503);
      expect(refused.headers.get("location")).toBeNull();

      await expireLink(asset.id);
      await resetHousekeeping();
      await runHousekeeping();
      quiet.mockRestore();
      expect(await objectExists(privateBucket, row.storageKey)).toBe(false);
      expect((await assetRow(asset.id))?.brokenAt).toBeInstanceOf(Date);
      expect((await getAsset(asset.id)).broken).toBe(true);
      expect((await visit(fileId)).status).toBe(404);
    });

    it("keys stored address hashes with a server secret", () => {
      const day = new Date("2026-01-01T00:00:00Z");
      const plain = createHash("sha256").update("203.0.113.7|2026-01-01").digest("hex");
      const subject = rateLimitSubject("203.0.113.7", day);
      expect(subject).not.toBe(plain.slice(0, 32));
      vi.stubEnv("DATABASE_URL", "postgres://other:secret@db.example.com/x");
      expect(rateLimitSubject("203.0.113.7", day)).not.toBe(subject);
      vi.unstubAllEnvs();
      stubTestEnv();
    });

    it("gives HEAD its own budget and counts one download per address and file an hour", async () => {
      vi.stubEnv("TRUST_PROXY_HEADERS", "1");
      const { asset, upload } = await single(16, "download-file");
      await put(upload.url, upload.headers, Buffer.alloc(16, "a"));
      await completeUpload(asset.id);
      const fileId = await publish(asset.id);
      const request = (method: "GET" | "HEAD", ip: string) =>
        (method === "GET" ? downloadRoute : downloadHead)(
          new NextRequest(`http://localhost/api/downloads/file/${fileId}`, {
            method,
            headers: { "x-forwarded-for": ip, "user-agent": "Mozilla/5.0" },
          }),
          { params: Promise.resolve({ fileId }) },
        );
      const count = async () =>
        (
          await getDb()
            .select()
            .from(schema.downloadFiles)
            .where(eq(schema.downloadFiles.id, fileId))
        )[0]!.downloadCount;

      for (let i = 0; i < 40; i++) expect((await request("HEAD", "198.51.100.77")).status).toBe(302);
      expect((await request("HEAD", "198.51.100.77")).status).toBe(429);
      expect(await count()).toBe(0);
      expect((await request("GET", "198.51.100.77")).status).toBe(302);
      expect((await request("GET", "198.51.100.77")).status).toBe(302);
      expect(await count()).toBe(1);
      await request("GET", "198.51.100.78");
      expect(await count()).toBe(2);
    });

    it("counts every download when no address can be known", async () => {
      vi.stubEnv("TRUST_PROXY_HEADERS", "");
      vi.stubEnv("VERCEL", "");
      const { asset, upload } = await single(16, "download-file");
      await put(upload.url, upload.headers, Buffer.alloc(16, "a"));
      await completeUpload(asset.id);
      const fileId = await publish(asset.id);
      const request = () =>
        downloadRoute(
          new NextRequest(`http://localhost/api/downloads/file/${fileId}`, {
            headers: { "user-agent": "Mozilla/5.0" },
          }),
          { params: Promise.resolve({ fileId }) },
        );
      for (let i = 0; i < 70; i++) expect((await request()).status).toBe(302);
      const [row] = await getDb()
        .select()
        .from(schema.downloadFiles)
        .where(eq(schema.downloadFiles.id, fileId));
      expect(row!.downloadCount).toBe(70);
      vi.stubEnv("TRUST_PROXY_HEADERS", "1");
    });

    it("keeps only the global cap for an unknown address", async () => {
      const options = { limit: 2, windowSeconds: 60, globalLimit: 4 };
      const take = async (ip: string) => (await takeRateLimit("probe", ip, options)).allowed;
      for (let i = 0; i < 4; i++) expect(await take("unknown")).toBe(true);
      expect(await take("unknown")).toBe(false);
    });

    it.each([
      ["1", "seen"],
      ["", "unknown"],
    ])("tells the dashboard whether addresses are known (%s)", async (trust, expected) => {
      vi.stubEnv("TRUST_PROXY_HEADERS", trust);
      vi.stubEnv("VERCEL", "");
      const { token } = await createSession({ ip: "10.0.0.7", userAgent: null });
      const response = await healthRoute(
        new NextRequest("http://localhost/api/admin/system/health", {
          headers: {
            host: "localhost",
            cookie: `ka_session=${token}`,
            "x-forwarded-for": "203.0.113.9",
          },
        }),
        { params: Promise.resolve({}) },
      );
      expect((await response.json()).data.clientAddress).toBe(expected);
      vi.stubEnv("TRUST_PROXY_HEADERS", "1");
    });

    it("removes a changed public file and stops publishing its address, once", async () => {
      const make = async () => {
        const { asset, upload } = await single(64);
        await put(upload.url, upload.headers, png(64));
        await completeUpload(asset.id);
        await expireLink(asset.id);
        return (await assetRow(asset.id))!;
      };
      const changed = await make();
      const intact = await make();
      await overwrite(publicBucket, changed.storageKey, png(64));
      await resetHousekeeping();
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      await runHousekeeping();
      quiet.mockRestore();
      expect(await objectExists(publicBucket, changed.storageKey)).toBe(false);
      expect((await getAsset(changed.id)).url).toBeNull();
      expect(await objectExists(publicBucket, intact.storageKey)).toBe(true);
      expect((await getAsset(intact.id)).broken).toBe(false);
      expect((await assetRow(intact.id))?.linkExpiresAt).toBeNull();
    });

    it("leaves nothing behind when someone else used the link first", async () => {
      const { asset, upload } = await single(64);
      const key = (await assetRow(asset.id))!.storageKey;
      expect((await put(upload.url, upload.headers, png(64))).status).toBe(200);
      expect((await put(upload.url, upload.headers, png(64))).status).toBe(412);
      await abortUpload(asset.id);
      expect(await assetRow(asset.id)).toBeUndefined();
      expect(await objectExists(publicBucket, key)).toBe(false);
      expect(await errorOf(completeUpload(asset.id))).toMatchObject({ status: 404 });

      expect((await put(upload.url, upload.headers, png(64))).status).toBe(200);
      await getDb().update(schema.storageTombstones).set({ deleteAfter: hour });
      await resetHousekeeping();
      await runHousekeeping();
      expect(await objectExists(publicBucket, key)).toBe(false);
    });

    const idleCleanup = async () => {
      forgetCleanupAttempt();
      await getDb().delete(schema.siteSettings).where(eq(schema.siteSettings.key, "_cleanup"));
    };
    const adminRequest = async (cookie?: string) =>
      sessionsRoute(
        new NextRequest("http://localhost/api/admin/auth/sessions", {
          headers: { host: "localhost", ...(cookie ? { cookie } : {}) },
        }),
        { params: Promise.resolve({}) },
      );
    async function recreatedAfterDelete() {
      const { asset, upload } = await single(64);
      const key = (await assetRow(asset.id))!.storageKey;
      await put(upload.url, upload.headers, png(64));
      await completeUpload(asset.id);
      await deleteAsset(asset.id);
      expect((await put(upload.url, upload.headers, png(64))).status).toBe(200);
      await getDb().update(schema.storageTombstones).set({ deleteAfter: hour });
      return key;
    }

    it("cleans up on any signed-in dashboard request, never on an anonymous one", async () => {
      const key = await recreatedAfterDelete();
      await idleCleanup();
      for (const cookie of [undefined, `ka_session=${"A".repeat(43)}`]) {
        expect((await adminRequest(cookie)).status).toBe(401);
      }
      expect(await objectExists(publicBucket, key)).toBe(true);
      const { token } = await createSession({ ip: "10.0.0.8", userAgent: null });
      expect((await adminRequest(`ka_session=${token}`)).status).toBe(200);
      expect(await objectExists(publicBucket, key)).toBe(false);
    });

    it("lets one caller in ten minutes do the cleanup", async () => {
      await idleCleanup();
      const claims = await Promise.all(Array.from({ length: 8 }, () => claimCleanup()));
      expect(claims.filter(Boolean)).toHaveLength(1);
      expect(await claimCleanup()).toBe(false);
      await getDb()
        .update(schema.siteSettings)
        .set({ updatedAt: sql`now() - interval '11 minutes'` })
        .where(eq(schema.siteSettings.key, "_cleanup"));
      expect(await claimCleanup()).toBe(true);
    });

    async function changedUpload() {
      const { asset, upload } = await single(64);
      await put(upload.url, upload.headers, png(64));
      await completeUpload(asset.id);
      await getDb()
        .update(schema.mediaAssets)
        .set({ etag: '"different"', linkExpiresAt: sql`now() - interval '2 hours'` })
        .where(eq(schema.mediaAssets.id, asset.id));
      return asset.id;
    }

    it("refreshes the public pages when a changed file is removed, and only then", async () => {
      await getDb().update(schema.mediaAssets).set({ linkExpiresAt: null });
      revalidated.length = 0;
      await idleCleanup();
      await runDeferredCleanup();
      expect(revalidated).toEqual([]);
      const id = await changedUpload();
      await idleCleanup();
      await runDeferredCleanup();
      expect((await assetRow(id))!.brokenAt).not.toBeNull();
      expect(revalidated).toEqual(["content"]);
    });

    // A refresh asked for after the request has ended is silently dropped by Next.
    it("never changes anything public after handing the request back", async () => {
      await getDb().update(schema.mediaAssets).set({ linkExpiresAt: null });
      const id = await changedUpload();
      await idleCleanup();
      const s3 = getStorage().s3;
      const real = s3.send.bind(s3) as (command: unknown) => Promise<object>;
      const send = vi.spyOn(s3, "send").mockImplementation((async (command: unknown) => {
        if (command instanceof HeadObjectCommand) await new Promise((r) => setTimeout(r, 1900));
        return real(command);
      }) as never);
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      revalidated.length = 0;
      await runDeferredCleanup();
      await new Promise((r) => setTimeout(r, 1200));
      expect((await assetRow(id))!.brokenAt).toBeNull();
      expect(revalidated).toEqual([]);
      send.mockRestore();
      quiet.mockRestore();
      await getDb().update(schema.mediaAssets).set({ linkExpiresAt: null });
    });

    it("asks the database for the slot once per period, however many requests arrive", async () => {
      await idleCleanup();
      const insert = vi.spyOn(getDb(), "insert");
      const claims = () => insert.mock.calls.filter(([t]) => t === schema.siteSettings).length;
      for (let i = 0; i < 5; i++) await runDeferredCleanup();
      await Promise.all([runDeferredCleanup(), runDeferredCleanup()]);
      expect(claims()).toBe(1);
      const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
      await runDeferredCleanup();
      await runDeferredCleanup();
      expect(claims()).toBe(2);
      later.mockRestore();
      insert.mockRestore();
    });

    it("answers the request even when cleanup fails or hangs", async () => {
      await recreatedAfterDelete();
      const { token } = await createSession({ ip: "10.0.0.8", userAgent: null });
      const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
      for (const outcome of [() => Promise.reject(new Error("down")), () => new Promise(() => {})]) {
        await idleCleanup();
        const send = vi.spyOn(getStorage().s3, "send").mockImplementation(outcome as never);
        const started = Date.now();
        expect((await adminRequest(`ka_session=${token}`)).status).toBe(200);
        expect(Date.now() - started).toBeLessThan(3000);
        send.mockRestore();
      }
      quiet.mockRestore();
      await getDb().delete(schema.storageTombstones);
    });

    it("deletes again after expiry what a live link may have recreated", async () => {
      const { asset, upload } = await single(64);
      const key = (await assetRow(asset.id))!.storageKey;
      await put(upload.url, upload.headers, png(64));
      await completeUpload(asset.id);
      await deleteAsset(asset.id);
      expect(await assetRow(asset.id)).toBeUndefined();
      expect((await put(upload.url, upload.headers, png(64))).status).toBe(200);
      await getDb().update(schema.storageTombstones).set({ deleteAfter: hour });
      await resetHousekeeping();
      await runHousekeeping();
      expect(await objectExists(publicBucket, key)).toBe(false);
      expect(await getDb().$count(schema.storageTombstones)).toBe(0);
    });
  });
});
