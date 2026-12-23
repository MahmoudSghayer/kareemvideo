import { describe, expect, it, vi } from "vitest";
import { deviceCookieFor, sessionCookieFor } from "@/lib/auth/cookie-names";
import { getScriptDatabaseUrl } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";
import { clientIp, isSameOrigin } from "@/lib/http/request";
import { normaliseOrigin } from "@/lib/storage/origins";

const headers = (init: Record<string, string>) => new Headers(init);

describe("session cookie selection", () => {
  it.each([
    ["https", "kareem.video", "__Host-ka_session", true],
    ["https", "localhost:3000", "__Host-ka_session", true],
    ["http", "localhost:3201", "ka_session", false],
    ["http", "127.0.0.1", "ka_session", false],
    ["http", "kareem.video", "__Host-ka_session", true],
    ["http", "localhost.evil.test", "__Host-ka_session", true],
    [null, null, "__Host-ka_session", true],
  ])("%s %s -> %s", (forwardedProto, host, name, secure) => {
    expect(sessionCookieFor({ forwardedProto, host })).toEqual({ name, secure });
  });
});

describe("device cookie selection", () => {
  it("follows the same local-http rule as the session cookie", () => {
    expect(deviceCookieFor({ forwardedProto: "http", host: "localhost:3201" })).toEqual({
      name: "ka_device",
      secure: false,
    });
    expect(deviceCookieFor({ forwardedProto: "https", host: "kareem.video" })).toEqual({
      name: "__Host-ka_device",
      secure: true,
    });
  });
});

describe("script database URL", () => {
  it("prefers the direct connection and falls back to DATABASE_URL", () => {
    vi.stubEnv("DATABASE_URL", "postgres://pooled");
    vi.stubEnv("DIRECT_DATABASE_URL", "postgres://direct");
    expect(getScriptDatabaseUrl()).toBe("postgres://direct");
    vi.stubEnv("DIRECT_DATABASE_URL", "");
    expect(getScriptDatabaseUrl()).toBe("postgres://pooled");
    vi.stubEnv("DATABASE_URL", "");
    expect(getScriptDatabaseUrl()).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("client IP", () => {
  it("prefers the platform headers in order", () => {
    const all = {
      "x-vercel-forwarded-for": "1.1.1.1",
      "x-real-ip": "2.2.2.2",
      "x-forwarded-for": "3.3.3.3, 4.4.4.4",
    };
    expect(clientIp(headers(all))).toBe("1.1.1.1");
    expect(clientIp(headers({ "x-real-ip": "2.2.2.2" }))).toBe("2.2.2.2");
    expect(clientIp(headers({ "x-forwarded-for": "3.3.3.3, 4.4.4.4" }))).toBe("3.3.3.3");
    expect(clientIp(headers({}))).toBe("unknown");
  });
});

describe("same-origin check", () => {
  it.each<[Record<string, string>, boolean]>([
    [{ origin: "https://kareem.video" }, true],
    [{ origin: "https://evil.test" }, false],
    [{ origin: "https://kareem.video.evil.test" }, false],
    [{ origin: "https://kareem.video:8443" }, false],
    [{ origin: "null" }, false],
    [{ "sec-fetch-site": "same-origin" }, true],
    [{ "sec-fetch-site": "same-site" }, false],
    [{}, false],
    [{ origin: "https://evil.test", "sec-fetch-site": "same-origin" }, false],
  ])("%j -> %s", (init, expected) => {
    expect(isSameOrigin(headers(init), "kareem.video")).toBe(expected);
  });

  it("treats an explicit default port as the same host", () => {
    const init = headers({ origin: "https://kareem.video" });
    expect(isSameOrigin(init, "kareem.video:443")).toBe(true);
  });
});

describe("normaliseOrigin", () => {
  it("accepts bare origins only", () => {
    expect(normaliseOrigin("https://kareem.video/")).toBe("https://kareem.video");
    expect(normaliseOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    for (const bad of ["*", "https://*.kareem.video", "https://a.test/path", "ftp://a.test", ""]) {
      expect(normaliseOrigin(bad), bad).toBeNull();
    }
  });
});

describe("describeError", () => {
  it("keeps query parameters and row values out of the log line", () => {
    const cause = Object.assign(new Error("duplicate key"), {
      code: "23505",
      detail: "Key (token_hash)=(SECRET-DETAIL) already exists.",
    });
    const error = Object.assign(new Error("Failed query: insert\nparams: SECRET-PARAM"), {
      query: "insert into t values ($1)",
      params: ["SECRET-PARAM"],
      cause,
    });
    const text = describeError(error);
    expect(text).toContain("duplicate key [23505]");
    expect(text).not.toContain("SECRET");
  });
});
