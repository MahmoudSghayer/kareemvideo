// Run against a live server sharing this environment:
//   TEST_BASE_URL=http://localhost:3201 DATABASE_URL=... ADMIN_SETUP_TOKEN=... npx vitest run tests/http
// It resets the access code and sessions, so it only runs against a local server and database.
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const base = process.env.TEST_BASE_URL;
const databaseUrl = process.env.DATABASE_URL;
const setupToken = process.env.ADMIN_SETUP_TOKEN;
const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
const enabled = Boolean(
  base && databaseUrl && setupToken && isLocal(base) && isLocal(databaseUrl),
);

const ID = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
const screens = ["/admin/security", `/admin/portfolio/${ID}`, "/admin/files?kind=image&q=a%20b"];

describe.skipIf(!enabled)("an ended session keeps the owner's place", () => {
  const sql = enabled ? postgres(databaseUrl as string, { max: 1, onnotice: () => {} }) : null;
  const reset = async () => {
    await sql!`delete from login_attempts`;
    await sql!`delete from admin_devices`;
    await sql!`delete from admin_credentials`;
    await sql!`delete from admin_sessions`;
  };
  let cookie = "";

  beforeAll(async () => {
    await reset();
    const response = await fetch(`${base}/api/admin/auth/setup`, {
      method: "POST",
      headers: { origin: new URL(base as string).origin, "content-type": "application/json" },
      body: JSON.stringify({ setupToken, pin: "639402-return" }),
    });
    cookie = response.headers
      .getSetCookie()
      .find((line) => line.startsWith("ka_session="))!
      .split(";")[0] as string;
    await sql!`delete from admin_sessions`;
  });
  afterAll(async () => {
    await reset();
    await sql!.end();
  });

  // Next rewrites "%20" in a query as "+"; both mean the same address.
  const address = (path: string) => {
    const url = new URL(path, "http://screen.invalid");
    return `${url.pathname}?${[...url.searchParams].join("&")}`;
  };

  /** Where a request for `path` sends the browser: a redirect, or an order inside the payload. */
  async function destination(path: string, headers: Record<string, string> = {}) {
    const response = await fetch(`${base}${path}`, {
      redirect: "manual",
      headers: { cookie, ...headers },
    });
    const body = await response.text();
    const target =
      response.headers.get("location") ??
      /NEXT_REDIRECT;\w+;([^;"]+);/.exec(body)?.[1] ??
      /url=(\/admin\/login[^"]*)"/.exec(body)?.[1];
    if (!target) throw new Error(`${path} answered ${response.status} without a redirect`);
    const url = new URL(target.replaceAll("&amp;", "&"), base);
    const next = url.searchParams.get("next");
    return { pathname: url.pathname, next: next && address(next) };
  }

  const flight = (path: string) => `${path}${path.includes("?") ? "&" : "?"}_rsc=1abc2`;

  it.each(screens)("on a document load of %s", async (screen) => {
    expect(await destination(screen)).toEqual({ pathname: "/admin/login", next: address(screen) });
  });

  it.each(screens)("on a client-side navigation to %s", async (screen) => {
    expect(await destination(flight(screen), { RSC: "1" })).toEqual({
      pathname: "/admin/login",
      next: address(screen),
    });
  });

  it.each(["/admin/settings", "https://evil.example/admin", "//evil.example"])(
    "never takes the address from a header the browser sent (%s)",
    async (forged) => {
      expect(await destination("/admin/security", { "x-ka-path": forged })).toEqual({
        pathname: "/admin/login",
        next: address("/admin/security"),
      });
    },
  );

  it("says nothing for the Overview, which is where sign-in goes anyway", async () => {
    expect(await destination("/admin")).toEqual({ pathname: "/admin/login", next: null });
  });
});
