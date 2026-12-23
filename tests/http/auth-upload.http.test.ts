// Run against a live server sharing this environment:
//   TEST_BASE_URL=http://localhost:3201 DATABASE_URL=... ADMIN_SETUP_TOKEN=... npx vitest run tests/http
// It resets the PIN, sessions and lockout table, so it only runs against a local server and database.
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const base = process.env.TEST_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const setupToken = process.env.ADMIN_SETUP_TOKEN;
const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
const enabled = Boolean(
  base && databaseUrl && setupToken && isLocal(base) && isLocal(databaseUrl),
);

const PIN = "582931-http";

interface Options {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
  origin?: string | null;
  ip?: string;
}

async function call(method: string, path: string, options: Options = {}) {
  const headers: Record<string, string> = {
    "x-forwarded-for": options.ip ?? "203.0.113.1",
    ...options.headers,
  };
  const origin = options.origin === undefined ? new URL(base as string).origin : options.origin;
  if (origin !== null && method !== "GET") headers.origin = origin;
  if (options.cookie) headers.cookie = options.cookie;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    redirect: "manual",
  });
  const text = await response.text();
  const json = response.headers.get("content-type")?.includes("application/json")
    ? JSON.parse(text)
    : null;
  return { status: response.status, headers: response.headers, json };
}

type Res = { headers: Headers };
/** The Set-Cookie line for `name`, or "". */
const setCookie = (res: Res, name = "ka_session") =>
  res.headers.getSetCookie().find((line) => line.startsWith(`${name}=`)) ?? "";
const cookiePair = (res: Res, name?: string) => setCookie(res, name).split(";")[0] as string;

describe.skipIf(!enabled)("auth and upload HTTP contract", () => {
  const sql = enabled ? postgres(databaseUrl as string, { max: 1, onnotice: () => {} }) : null;
  const resetLockout = () => sql!`delete from login_attempts`;
  let cookie = "";

  const loginAs = async (pin: string, ip?: string) =>
    call("POST", "/api/admin/auth/login", { body: { pin }, ip });

  beforeAll(async () => {
    await sql!`delete from admin_devices`;
    await sql!`delete from admin_credentials`;
    await sql!`delete from admin_sessions`;
  });
  beforeEach(async () => {
    await resetLockout();
  });
  afterAll(async () => {
    await resetLockout();
    await sql!`delete from admin_sessions`;
    await sql!`delete from admin_credentials`;
    await sql!`delete from admin_devices`;
    await sql!.end();
  });

  it("reports the unconfigured state and refuses login", async () => {
    const res = await call("GET", "/api/admin/auth/session");
    expect(res.json).toEqual({
      ok: true,
      data: { authenticated: false, pinConfigured: false, setupEnabled: true, dbConfigured: true },
    });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const login = await loginAs(PIN);
    expect(login.status).toBe(409);
    expect(login.json.error.code).toBe("not_configured");
  });

  it("sets up the PIN with the setup token only", async () => {
    const bad = await call("POST", "/api/admin/auth/setup", {
      body: { setupToken: "x".repeat(32), pin: PIN },
    });
    expect(bad.status).toBe(401);
    expect(bad.json.error).toMatchObject({ code: "invalid_setup_token", attemptsRemaining: 4 });

    const weak = await call("POST", "/api/admin/auth/setup", {
      body: { setupToken, pin: "582931740" },
    });
    expect(weak.status).toBe(400);
    expect(weak.json.error.fields.pin).toHaveLength(1);

    const good = await call("POST", "/api/admin/auth/setup", { body: { setupToken, pin: PIN } });
    expect(good.status).toBe(200);
    expect(setCookie(good)).toContain("ka_session=");
    expect(setCookie(good, "ka_device")).toContain("ka_device=");
  });

  it("logs in with a local cookie over http and a __Host- cookie over https", async () => {
    const local = await loginAs(PIN);
    expect(local.status).toBe(200);
    expect(local.json).toEqual({ ok: true, data: {} });
    expect(setCookie(local)).toMatch(/^ka_session=[A-Za-z0-9_-]{43};/);
    expect(setCookie(local)).toMatch(/HttpOnly/i);
    expect(setCookie(local)).toMatch(/SameSite=strict/i);
    expect(setCookie(local)).toMatch(/Path=\//);
    expect(setCookie(local)).toContain("Max-Age=604800");
    expect(setCookie(local)).not.toMatch(/Secure/i);
    cookie = cookiePair(local);

    const secure = await call("POST", "/api/admin/auth/login", {
      body: { pin: PIN },
      headers: { "x-forwarded-proto": "https" },
      origin: new URL(base as string).origin.replace("http:", "https:"),
    });
    for (const name of ["__Host-ka_session", "__Host-ka_device"]) {
      expect(setCookie(secure, name)).toMatch(/Secure/i);
      expect(setCookie(secure, name)).toMatch(/HttpOnly/i);
      expect(setCookie(secure, name)).toMatch(/SameSite=strict/i);
      expect(setCookie(secure, name)).toMatch(/Path=\//);
    }

    const device = setCookie(local, "ka_device");
    expect(device).toMatch(/^ka_device=[A-Za-z0-9_-]{43};/);
    expect(device).toMatch(/HttpOnly/i);
    expect(device).toMatch(/SameSite=strict/i);
    expect(device).toContain(`Max-Age=${400 * 24 * 60 * 60}`);
    expect(device).not.toMatch(/Secure/i);
    const known = await call("POST", "/api/admin/auth/login", {
      body: { pin: PIN },
      cookie: cookiePair(local, "ka_device"),
    });
    expect(cookiePair(known, "ka_device")).toBe(cookiePair(local, "ka_device"));

    // A device cookie is not a session.
    const asSession = await call("GET", "/api/admin/auth/sessions", {
      cookie: `ka_session=${cookiePair(local, "ka_device").split("=")[1]}; ${cookiePair(local, "ka_device")}`,
    });
    expect(asSession.status).toBe(401);

    // The local cookie name must not be accepted on an HTTPS request.
    const smuggled = await call("GET", "/api/admin/auth/sessions", {
      cookie,
      headers: { "x-forwarded-proto": "https" },
    });
    expect(smuggled.status).toBe(401);
  });

  it("locks out after 5 wrong PINs", async () => {
    for (let i = 0; i < 5; i++) {
      const res = await loginAs("000111222");
      expect(res.status).toBe(401);
      expect(res.json.error).toMatchObject({ code: "invalid_pin", attemptsRemaining: 4 - i });
    }
    const locked = await loginAs(PIN);
    expect(locked.status).toBe(429);
    expect(locked.json.error.code).toBe("locked");
    expect(locked.json.error.retryAfterSeconds).toBeGreaterThan(800);
    expect(locked.headers.get("retry-after")).toBe(String(locked.json.error.retryAfterSeconds));
    expect(locked.headers.getSetCookie()).toEqual([]);
    expect((await loginAs(PIN, "203.0.113.2")).status).toBe(200);
  });

  it("exempts a trusted device and setup from a global lock", async () => {
    const device = cookiePair(await loginAs(PIN), "ka_device");
    await sql!`
      insert into login_attempts (ip, kind, success)
      select '198.51.100.' || (n % 4), 'login', false from generate_series(1, 20) n`;
    const attempt = (pin: string, cookieHeader?: string) =>
      call("POST", "/api/admin/auth/login", {
        body: { pin },
        cookie: cookieHeader,
        ip: "203.0.113.50",
      });
    expect((await attempt(PIN)).status).toBe(429);
    expect((await attempt(PIN, `ka_device=${"A".repeat(43)}`)).status).toBe(429);
    expect((await attempt(PIN, device)).status).toBe(200);

    for (let i = 0; i < 5; i++) {
      const res = await attempt("000111222", device);
      expect(res.json.error).toMatchObject({ code: "invalid_pin", attemptsRemaining: 4 - i });
    }
    expect((await attempt(PIN, device)).status).toBe(429);

    const recovered = await call("POST", "/api/admin/auth/setup", {
      body: { setupToken, pin: PIN },
      ip: "203.0.113.50",
    });
    expect(recovered.status).toBe(200);
    // Recovery drops every old device and session, and the new device is exempt straight away.
    const fresh = cookiePair(recovered, "ka_device");
    expect(fresh).not.toBe(device);
    expect((await attempt(PIN, fresh)).status).toBe(200);
    expect((await call("GET", "/api/admin/auth/sessions", { cookie })).status).toBe(401);
    cookie = cookiePair(recovered);
  });

  it("answers the session endpoint and lists sessions", async () => {
    const res = await call("GET", "/api/admin/auth/session", { cookie });
    expect(res.json.data).toMatchObject({ authenticated: true, pinConfigured: true });
    const list = await call("GET", "/api/admin/auth/sessions", { cookie });
    expect(list.json.data.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    expect(JSON.stringify(list.json)).not.toContain(cookie.split("=")[1]);
    const attempts = await call("GET", "/api/admin/auth/attempts", { cookie });
    expect(attempts.status).toBe(200);
  });

  it("rejects cross-origin and origin-less writes", async () => {
    for (const options of [
      { origin: "https://evil.example" },
      { origin: null },
      { origin: null, headers: { "sec-fetch-site": "cross-site" } },
    ]) {
      const res = await call("POST", "/api/admin/auth/logout", { cookie, ...options });
      expect(res.status).toBe(403);
      expect(res.json.error.code).toBe("bad_origin");
    }
    const login = await call("POST", "/api/admin/auth/login", {
      body: { pin: PIN },
      origin: "https://evil.example",
    });
    expect(login.status).toBe(403);
    expect((await call("GET", "/api/admin/auth/sessions", { cookie })).status).toBe(200);
  });

  it("answers 401 to unauthenticated and forged requests, and redirects pages", async () => {
    for (const forged of [undefined, `ka_session=${"A".repeat(43)}`]) {
      const res = await call("GET", "/api/admin/system/health", { cookie: forged });
      expect(res.status).toBe(401);
      expect(res.json.error.code).toBe("unauthenticated");
      expect(res.headers.get("cache-control")).toBe("no-store");
      const job = await call("POST", "/api/admin/system/housekeeping", { cookie: forged });
      expect(job.status).toBe(401);
    }
    const page = await call("GET", "/admin/downloads?tab=1");
    expect(page.status).toBe(307);
    const location = new URL(page.headers.get("location") as string, base);
    expect(location.pathname).toBe("/admin/login");
    expect(location.searchParams.get("next")).toBe("/admin/downloads?tab=1");
    expect(page.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(page.headers.get("x-frame-options")).toBe("DENY");
  });

  it("reports system health and applies CORS", async () => {
    const health = await call("GET", "/api/admin/system/health", { cookie });
    expect(health.json.data).toMatchObject({
      db: { ok: true },
      storage: {
        configured: true,
        publicBucket: { ok: true },
        privateBucket: { ok: true },
        publicUrl: { ok: true },
        presignedUpload: { ok: true },
      },
      setupTokenPresent: true,
    });
    const cors = await call("POST", "/api/admin/system/storage-cors", { cookie, body: {} });
    expect(cors.json).toEqual({ ok: true, data: { origins: [new URL(base as string).origin] } });
  });

  it("round-trips an upload", async () => {
    const invalid = await call("POST", "/api/admin/uploads", { cookie, body: { size: -1 } });
    expect(invalid.status).toBe(400);
    expect(invalid.json.error.code).toBe("validation_error");
    expect(invalid.json.error.fields.purpose).toBeDefined();

    const svg = await call("POST", "/api/admin/uploads", {
      cookie,
      body: { purpose: "cover", filename: "x.svg", contentType: "image/svg+xml", size: 10 },
    });
    expect(svg.status).toBe(415);

    const bytes = randomBytes(512);
    bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const created = await call("POST", "/api/admin/uploads", {
      cookie,
      body: { purpose: "cover", filename: "a.png", contentType: "image/png", size: 512 },
    });
    expect(created.status).toBe(200);
    const { asset, upload } = created.json.data;
    expect(upload.mode).toBe("single");
    const put = await fetch(upload.url, {
      method: "PUT",
      headers: upload.headers,
      body: new Uint8Array(bytes),
    });
    expect(put.status).toBe(200);
    const done = await call("POST", `/api/admin/uploads/${asset.id}/complete`, {
      cookie,
      body: { meta: { width: 4, height: 4 } },
    });
    expect(done.json.data.asset).toMatchObject({ status: "ready", width: 4 });
    expect((await fetch(done.json.data.asset.url)).status).toBe(200);

    const big = await call("POST", "/api/admin/uploads", {
      cookie,
      body: { purpose: "download-file", filename: "b.zip", contentType: "", size: 70_000_000 },
    });
    expect(big.json.data.upload).toMatchObject({ mode: "multipart", partCount: 5 });
    const bigId = big.json.data.asset.id;
    const parts = await call("POST", `/api/admin/uploads/${bigId}/parts`, {
      cookie,
      body: { partNumbers: [1, 5] },
    });
    expect(parts.json.data.parts.map((p: { partNumber: number }) => p.partNumber)).toEqual([1, 5]);
    const abort = await call("POST", `/api/admin/uploads/${bigId}/abort`, { cookie });
    expect(abort.json).toEqual({ ok: true, data: {} });
    const missing = await call("POST", "/api/admin/uploads/not-a-uuid/complete", {
      cookie,
      body: {},
    });
    expect(missing.status).toBe(404);
    await sql!`update media_assets set status = 'deleting' where id = ${asset.id}`;
  });

  it("changes the PIN, revokes sessions and logs out", async () => {
    const other = cookiePair(await loginAs(PIN));
    const wrong = await call("POST", "/api/admin/auth/change-pin", {
      cookie,
      body: { currentPin: "nope-nope", newPin: "774102-http" },
    });
    expect(wrong.json.error.code).toBe("invalid_pin");
    const same = await call("POST", "/api/admin/auth/change-pin", {
      cookie,
      body: { currentPin: PIN, newPin: PIN },
    });
    expect(same.json.error.code).toBe("pin_unchanged");
    const changed = await call("POST", "/api/admin/auth/change-pin", {
      cookie,
      body: { currentPin: PIN, newPin: "774102-http" },
    });
    expect(changed.status).toBe(200);
    const stale = cookie;
    cookie = cookiePair(changed);
    expect((await call("GET", "/api/admin/auth/sessions", { cookie: stale })).status).toBe(401);
    expect((await call("GET", "/api/admin/auth/sessions", { cookie: other })).status).toBe(401);
    expect((await loginAs(PIN)).status).toBe(401);

    const second = cookiePair(await loginAs("774102-http"));
    const list = await call("GET", "/api/admin/auth/sessions", { cookie });
    const target = list.json.data.find((s: { current: boolean }) => !s.current);
    const revoked = await call("DELETE", `/api/admin/auth/sessions/${target.id}`, { cookie });
    expect(revoked.status).toBe(200);
    const third = cookiePair(await loginAs("774102-http"));
    const others = await call("POST", "/api/admin/auth/sessions/revoke-others", { cookie });
    const replaced = cookie;
    cookie = cookiePair(others);
    for (const gone of [second, third, replaced]) {
      const res = await call("GET", "/api/admin/auth/session", { cookie: gone });
      expect(res.json.data.authenticated).toBe(false);
    }

    const out = await call("POST", "/api/admin/auth/logout", { cookie });
    expect(out.status).toBe(200);
    expect(setCookie(out)).toMatch(/^ka_session=;.*Max-Age=0/i);
    expect((await call("GET", "/api/admin/auth/sessions", { cookie })).status).toBe(401);
  });
});
