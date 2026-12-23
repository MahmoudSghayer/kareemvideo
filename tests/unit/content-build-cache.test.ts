// A build must not depend on what a data cache already holds: it cannot know which entries a
// change at run time has made stale.
import { afterEach, describe, expect, it, vi } from "vitest";

const calls: { key: string[]; tags?: string[] }[] = [];
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  unstable_cache: (_query: unknown, key: string[], options: { tags?: string[] }) => () => {
    calls.push({ key, tags: options.tags });
    return Promise.resolve([]);
  },
}));

/** The key and tags one getter caches under, in a freshly loaded process. */
async function cachedUnder(phase: string) {
  vi.resetModules();
  vi.stubEnv("DATABASE_URL", "postgres://unused@localhost:1/unused");
  vi.stubEnv("NEXT_PHASE", phase);
  const { getCachedPublishedDownloadSlugs } = await import("@/lib/content/public");
  await getCachedPublishedDownloadSlugs();
  return calls.pop()!;
}

describe("content cache during a build", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("keeps one key at run time, so entries are shared", async () => {
    expect(await cachedUnder("")).toEqual({ key: ["content", "slugs"], tags: ["content"] });
    expect((await cachedUnder("phase-production-server")).key).toEqual(["content", "slugs"]);
  });

  it("uses a key no earlier build or server has written, and still records the tag", async () => {
    const first = await cachedUnder("phase-production-build");
    const second = await cachedUnder("phase-production-build");
    for (const { key, tags } of [first, second]) {
      expect(key.slice(0, 2)).toEqual(["content", "slugs"]);
      expect(key).toHaveLength(3);
      expect(tags).toEqual(["content"]);
    }
    expect(first.key[2]).not.toBe(second.key[2]);
  });
});
