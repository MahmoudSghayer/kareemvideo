import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

interface Rule {
  source: string;
  headers: { key: string; value: string }[];
}

let rules: Rule[] = [];
beforeAll(async () => {
  vi.stubEnv("R2_PUBLIC_BASE_URL", "https://cdn.example.test/media");
  const config = (await import("@/next.config.mjs")).default;
  rules = (await config.headers!()) as Rule[];
});
afterAll(() => {
  vi.unstubAllEnvs();
});

const header = (source: string, key: string) =>
  rules.find((r) => r.source === source)?.headers.find((h) => h.key === key)?.value;

describe("response headers", () => {
  it("gives every response the baseline headers", () => {
    for (const key of [
      "X-Content-Type-Options",
      "Referrer-Policy",
      "X-Frame-Options",
      "Strict-Transport-Security",
    ]) {
      expect(header("/:path*", key)).toBeTruthy();
    }
  });

  it("gives public pages a content security policy", () => {
    const csp = header("/:path*", "Content-Security-Policy")!.split("; ");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("img-src 'self' data: blob: https://cdn.example.test");
    expect(csp).toContain("media-src 'self' blob: https://cdn.example.test");
  });

  it("lets the dashboard's policy override it", () => {
    const sources = rules.map((r) => r.source);
    expect(sources.indexOf("/admin/:path*")).toBeGreaterThan(sources.indexOf("/:path*"));
    expect(header("/admin/:path*", "Content-Security-Policy")).toContain("connect-src 'self'");
  });
});
