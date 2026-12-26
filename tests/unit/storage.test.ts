import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { applyBucketCors, attachmentDisposition, publicUrlFor } from "@/lib/storage/assets";
import { getStorage } from "@/lib/storage/client";
import { CorsNotPermittedError } from "@/lib/storage/errors";
import {
  PURPOSE_RULES,
  UPLOAD_PURPOSES,
  validateUpload,
  type UploadPurpose,
} from "@/lib/storage/file-rules";
import { buildStorageKey, sanitizeFilename } from "@/lib/storage/keys";
import { MAX_PARTS, partLength, planMultipart } from "@/lib/storage/multipart";

const MB = 1024 * 1024;
const limits = { imageBytes: 25 * MB, videoBytes: 2048 * MB, downloadBytes: 5120 * MB };

const check = (purpose: UploadPurpose, filename: string, contentType = "", size = 1000) =>
  validateUpload({ purpose, filename, contentType, size }, limits);

describe("validateUpload", () => {
  const accepted: [UploadPurpose, string, string, string][] = [
    ["portfolio-video", "reel.mp4", "video/mp4", "video/mp4"],
    ["portfolio-video", "reel.MOV", "", "video/quicktime"],
    ["portfolio-video", "reel.webm", "video/webm", "video/webm"],
    ["portfolio-video", "reel.m4v", "video/x-m4v", "video/x-m4v"],
    ["portfolio-image", "still.gif", "image/gif", "image/gif"],
    ["portfolio-image", "still.jpg", "image/jpg", "image/jpeg"],
    ["cover", "c.avif", "image/avif", "image/avif"],
    ["cover", "c.png", "application/octet-stream", "image/png"],
    ["screenshot", "s.webp", "image/webp", "image/webp"],
    ["screenshot", "s.gif", "", "image/gif"],
    ["client-logo", "logo.png", "image/png", "image/png"],
    ["download-file", "pack.zip", "application/x-zip-compressed", "application/octet-stream"],
    ["download-file", "tool.ts", "video/mp2t", "application/octet-stream"],
    ["download-file", "setup.exe", "application/x-msdownload", "application/octet-stream"],
    ["download-file", "look.cube", "", "application/octet-stream"],
    ["download-file", "page.html", "text/html; charset=utf-8", "application/octet-stream"],
    ["download-file", "bundle.tar.gz", "application/gzip", "application/octet-stream"],
  ];
  it.each(accepted)("%s accepts %s (%s)", (purpose, filename, contentType, stored) => {
    const rule = PURPOSE_RULES[purpose];
    expect(check(purpose, filename, contentType)).toMatchObject({
      ok: true,
      mimeType: stored,
      bucket: rule.bucket,
      folder: rule.folder,
    });
  });

  const rejected: [UploadPurpose, string, string, string][] = [
    ["portfolio-video", "reel.avi", "", "unsupported_type"],
    ["portfolio-video", "reel.mp4", "image/png", "mime_mismatch"],
    ["portfolio-image", "x.svg", "image/svg+xml", "unsupported_type"],
    ["portfolio-image", "x.png", "text/html", "mime_mismatch"],
    ["cover", "x.gif", "image/gif", "unsupported_type"],
    ["cover", "x.mp4", "video/mp4", "unsupported_type"],
    ["screenshot", "x.html", "text/html", "unsupported_type"],
    ["client-logo", "logo.gif", "", "unsupported_type"],
    ["client-logo", "logo.svg", "", "unsupported_type"],
    ["download-file", "icon.svg", "", "unsupported_type"],
    ["download-file", "noext", "", "unsupported_type"],
    ["download-file", "a.pdf", "image/png", "mime_mismatch"],
    ["download-file", "..", "", "bad_filename"],
    ["download-file", "x.constructor", "", "unsupported_type"],
  ];
  it.each(rejected)("%s rejects %s (%s) with %s", (purpose, filename, contentType, error) => {
    expect(check(purpose, filename, contentType)).toEqual({ ok: false, error });
  });

  it("enforces each purpose's size limit and rejects empty files", () => {
    const limitFor = {
      "portfolio-video": limits.videoBytes,
      "portfolio-image": limits.imageBytes,
      cover: limits.imageBytes,
      screenshot: limits.imageBytes,
      "client-logo": limits.imageBytes,
      "hero-picture": limits.imageBytes,
      "grade-picture": limits.imageBytes,
      "about-picture": limits.imageBytes,
      "download-file": limits.downloadBytes,
    };
    for (const purpose of UPLOAD_PURPOSES) {
      const name = Object.keys(PURPOSE_RULES[purpose].types)[0];
      const file = `a.${name}`;
      expect(check(purpose, file, "", limitFor[purpose]).ok, purpose).toBe(true);
      expect(check(purpose, file, "", limitFor[purpose] + 1)).toEqual({
        ok: false,
        error: "too_large",
      });
      expect(check(purpose, file, "", 0)).toEqual({ ok: false, error: "empty_file" });
      expect(check(purpose, file, "", 1.5)).toEqual({ ok: false, error: "empty_file" });
    }
  });
});

describe("filenames and keys", () => {
  it.each([
    ["../../etc/passwd", "passwd"],
    ["C:\\Users\\x\\My File.ZIP", "My File.zip"],
    ["  spaced \t\n  name .TXT ", "spaced name.txt"],
    ["evil\u202Egpj.exe", "evilgpj.exe"],
    ["null\u0000byte.png", "null byte.png"],
    ["مشروع الفيديو.MP4", "مشروع الفيديو.mp4"],
    [".htaccess", "htaccess"],
    ["a/b/..", ""],
    ['what?:"<>|*.pdf', "what.pdf"],
  ])("sanitizes %j", (input, expected) => {
    expect(sanitizeFilename(input)).toBe(expected);
  });

  it("caps long names at 150 characters and keeps the extension", () => {
    const name = sanitizeFilename(`${"🎬".repeat(400)}.MP4`);
    expect(Array.from(name)).toHaveLength(150);
    expect(name.endsWith(".mp4")).toBe(true);
    expect(name.isWellFormed()).toBe(true);
  });

  it("builds a key that cannot escape its folder", () => {
    const base = { prefix: "p/", folder: "downloads", assetId: "id" };
    expect(buildStorageKey({ ...base, filename: "../../x.zip" })).toBe("p/downloads/id/x.zip");
    expect(buildStorageKey({ ...base, filename: ".." })).toBe("p/downloads/id/file");
  });
});

describe("multipart sizing", () => {
  it("uses 16 MiB parts until 1000 parts would not be enough", () => {
    expect(planMultipart(65 * MB)).toEqual({ partSize: 16 * MB, partCount: 5 });
    expect(planMultipart(16_000 * MB)).toEqual({ partSize: 16 * MB, partCount: 1000 });
  });

  it.each([16_000 * MB + 1, 50 * 1024 * MB, 5 * 1024 * 1024 * MB])(
    "stays within the part limit for %d bytes",
    (size) => {
      const { partSize, partCount } = planMultipart(size);
      expect(partCount).toBeLessThanOrEqual(MAX_PARTS);
      const layout = { size, partSize, partCount };
      let total = 0;
      for (let n = 1; n <= partCount; n++) total += partLength(n, layout);
      expect(total).toBe(size);
      expect(partLength(partCount, layout)).toBeGreaterThan(0);
    },
  );
});

describe("public URLs and dispositions", () => {
  beforeAll(() => {
    vi.stubEnv("R2_ENDPOINT", "http://127.0.0.1:8333");
    vi.stubEnv("R2_ACCESS_KEY_ID", "a");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "b");
    vi.stubEnv("R2_PUBLIC_BUCKET", "pub");
    vi.stubEnv("R2_PRIVATE_BUCKET", "priv");
    vi.stubEnv("R2_PUBLIC_BASE_URL", "https://cdn.example.test/assets//");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  const asset = { bucket: "public" as const, status: "ready" as const, storageKey: "covers/1/x", brokenAt: null };

  it("encodes each path segment", () => {
    expect(publicUrlFor({ ...asset, storageKey: "covers/1/a b#c%?&é.png" })).toBe(
      "https://cdn.example.test/assets/covers/1/a%20b%23c%25%3F%26%C3%A9.png",
    );
  });

  it("returns null for private or unfinished assets", () => {
    expect(publicUrlFor({ ...asset, bucket: "private" })).toBeNull();
    expect(publicUrlFor({ ...asset, status: "pending" })).toBeNull();
    expect(publicUrlFor({ ...asset, status: "deleting" })).toBeNull();
  });

  it("reports a refused PutBucketCors with the rules to paste", async () => {
    const denied = Object.assign(new Error("Access Denied"), { name: "AccessDenied" });
    const send = vi.spyOn(getStorage().s3, "send").mockRejectedValue(denied as never);
    const error = await applyBucketCors(["https://kareem.video"]).catch((e: unknown) => e);
    send.mockRestore();
    expect(error).toBeInstanceOf(CorsNotPermittedError);
    expect((error as CorsNotPermittedError).corsRules).toEqual([
      {
        AllowedOrigins: ["https://kareem.video"],
        AllowedMethods: ["GET", "PUT", "HEAD"],
        AllowedHeaders: ["*"],
        ExposeHeaders: ["ETag"],
        MaxAgeSeconds: 3600,
      },
    ]);
  });

  it("uses filename* only when the name is not plain ASCII", () => {
    expect(attachmentDisposition("tool v2.zip")).toBe('attachment; filename="tool v2.zip"');
    expect(attachmentDisposition("أداة (1).zip")).toBe(
      "attachment; filename=\"____ (1).zip\"; filename*=UTF-8''%D8%A3%D8%AF%D8%A7%D8%A9%20%281%29.zip",
    );
    expect(attachmentDisposition('a"\r\nb.zip')).toBe('attachment; filename="a b.zip"');
  });
});
