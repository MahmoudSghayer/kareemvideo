// Runs against a throwaway database created next to DATABASE_URL, so existing data is untouched.
// It writes to (and re-applies CORS on) the configured buckets, hence local services only.
import { randomBytes } from "node:crypto";
import { CreateBucketCommand, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as storageCors } from "@/app/api/admin/system/storage-cors/route";
import { markAttemptSuccess, reserveAttempt } from "@/lib/auth/rate-limit";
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
import { changePin, login, resetPin, setupPin, signOutOthers } from "@/lib/auth/flows";
import { closeDb, getDb } from "@/lib/db/client";
import { runMigrations } from "@/lib/db/migrate";
import * as schema from "@/lib/db/schema";
import { seed } from "@/lib/db/seed";
import { getStorageEnv } from "@/lib/env";
import {
  applyBucketCors,
  cleanupStalePendingAssets,
  markAssetsDeleting,
  presignDownload,
  purgeDeletingAssets,
} from "@/lib/storage/assets";
import { getStorage } from "@/lib/storage/client";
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

describe.skipIf(!enabled)("integration", () => {
  const database = `ka_it_${randomBytes(4).toString("hex")}`;
  const admin = enabled ? postgres(baseUrl as string, { max: 1, onnotice: () => {} }) : null;

  beforeAll(async () => {
    await admin!.unsafe(`CREATE DATABASE ${database}`);
    const url = new URL(baseUrl as string);
    url.pathname = `/${database}`;
    vi.stubEnv("DATABASE_URL", url.toString());
    vi.stubEnv("R2_KEY_PREFIX", database);
    vi.stubEnv("ADMIN_SETUP_TOKEN", "integration-setup-token-0123456789");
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
    await admin!.unsafe(`DROP DATABASE ${database} WITH (FORCE)`);
    await admin!.end();
    vi.unstubAllEnvs();
  });

  describe("migrations and seed", () => {
    it("can run twice without duplicating or resurrecting anything", async () => {
      expect(await seed()).toBe(true);
      const first = await rowCounts();
      expect(first).toEqual({ categories: 11, items: 8, services: 6, clients: 10, settings: 8 });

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
      expect(await errorOf(setupPin(`${token}x`, "582931", origin))).toMatchObject({
        code: "invalid_setup_token",
      });
      expect(await errorOf(setupPin(token, "123456", origin))).toMatchObject({
        code: "pin_sequence",
      });
      const first = await setupPin(token, "582931", origin);
      const second = await login("582931", origin);
      expect(await findSession(second.token)).not.toBeNull();
      const recovered = await setupPin(token, "774102", origin);
      expect(await findSession(first.token)).toBeNull();
      expect(await findSession(second.token)).toBeNull();
      expect(await findSession(recovered.token)).not.toBeNull();
      expect(await errorOf(login("582931", origin))).toMatchObject({ code: "invalid_pin" });
    });
  });

  describe("trusted devices", () => {
    const origin = { ip: "10.9.0.1", userAgent: null };
    const count = () => getDb().$count(schema.adminDevices);
    beforeEach(async () => {
      await getDb().delete(schema.loginAttempts);
      await getDb().delete(schema.adminDevices);
      await resetPin("582931");
    });

    it("creates one on first login, reuses it, and stores only its hash", async () => {
      const first = await login("582931", origin);
      const again = await login("582931", origin, first.deviceToken);
      expect(again.deviceToken).toBe(first.deviceToken);
      expect(await count()).toBe(1);
      const [row] = await getDb().select().from(schema.adminDevices);
      expect(row?.tokenHash).toHaveLength(64);
      expect(JSON.stringify(row)).not.toContain(first.deviceToken);
      const unknown = await login("582931", origin, "A".repeat(43));
      expect(unknown.deviceToken).not.toBe("A".repeat(43));
      expect(await count()).toBe(2);
    });

    it("never works as a session", async () => {
      const { deviceToken } = await login("582931", origin);
      expect(await findSession(deviceToken)).toBeNull();
    });

    it("forgets devices on setup, and all others on change-pin and sign-out-others", async () => {
      const a = await login("582931", origin);
      const b = await login("582931", origin);
      const session = (await findSession(a.token))!;

      await signOutOthers(session, a.deviceToken);
      expect(await findDeviceId(a.deviceToken)).not.toBeNull();
      expect(await findDeviceId(b.deviceToken)).toBeNull();

      const c = await login("582931", origin);
      await changePin(session, "582931", "774102", origin.ip, a.deviceToken);
      expect(await findDeviceId(a.deviceToken)).not.toBeNull();
      expect(await findDeviceId(c.deviceToken)).toBeNull();

      const d = await setupPin("integration-setup-token-0123456789", "582931", origin);
      expect(await findDeviceId(a.deviceToken)).toBeNull();
      expect(await findDeviceId(d.deviceToken)).not.toBeNull();
      expect(await count()).toBe(1);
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
      await login("582931", origin);
      for (let i = 0; i < 5; i++) await reserveAttempt(origin.ip, "login");
      expect(await errorOf(login("582931", origin))).toMatchObject({ status: 429 });
      await resetPin("639402");
      expect(await count()).toBe(0);
      await expect(login("639402", origin)).resolves.toBeDefined();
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
        { params: {} },
      );
      send.mockRestore();
      expect(response.status).toBe(502);
      expect((await response.json()).error).toMatchObject({
        code: "cors_not_permitted",
        corsRules: [{ AllowedOrigins: ["http://localhost"] }],
      });
    });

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
      const [done, again] = await Promise.all([
        completeUpload(asset.id),
        completeUpload(asset.id),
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

    it("aborts an incomplete multipart upload on a wrong-size part", async () => {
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
      expect(await assetRow(asset.id)).toBeUndefined();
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
      expect(await cleanupStalePendingAssets()).toEqual({ purged: 1, failed: 0 });
      expect(await assetRow(stale.id)).toBeUndefined();
      expect(await assetRow(fresh.id)).toBeDefined();
    });
  });
});
