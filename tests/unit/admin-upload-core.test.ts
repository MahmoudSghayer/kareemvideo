import { describe, expect, it, vi } from "vitest";
import { ApiError, unwrapEnvelope } from "@/lib/admin/api";
import { createSessionUploads } from "@/lib/admin/session-uploads";
import { createProgressTracker, partReceipt, partSizeOf, preflight, putFailure, signingBatch, toUploadError, UploadError } from "@/lib/admin/upload-core";
import { addTags } from "@/lib/admin/tags";

const MB = 1024 * 1024;
const limits = { imageBytes: 25 * MB, videoBytes: 2048 * MB, downloadBytes: 5120 * MB };

describe("multipart planning", () => {
  it("sizes the last part and batches signing", () => {
    expect(partSizeOf(1, 70 * MB, 16 * MB)).toBe(16 * MB);
    expect(partSizeOf(5, 70 * MB, 16 * MB)).toBe(6 * MB);
    expect(signingBatch(1, 5, 8)).toEqual([1, 2, 3, 4, 5]);
    expect(signingBatch(9, 12, 8)).toEqual([9, 10, 11, 12]);
    expect(signingBatch(13, 12, 8)).toEqual([]);
  });

  it("tracks progress, speed and a retried part", () => {
    let now = 0;
    const tracker = createProgressTracker(100, () => now);
    now = 1000;
    expect(tracker.update(1, 25)).toMatchObject({ loaded: 25, fraction: 0.25, bytesPerSecond: 25, remainingSeconds: 3 });
    expect(tracker.reset(1).loaded).toBe(0);
    now = 2000;
    expect(tracker.confirm(1, 100).fraction).toBe(1);
  });
});

describe("storage answers", () => {
  it("fails a PUT storage did not take, 412 included", () => {
    expect(putFailure(200)).toBeNull();
    expect(putFailure(412)?.message).toContain("had already been used");
    expect(putFailure(403)?.message).toContain("HTTP 403");
  });

  it("keeps each part's ETag and fails when storage hides it", () => {
    expect(partReceipt(2, '"abc"')).toEqual({ partNumber: 2, etag: '"abc"' });
    expect(() => partReceipt(2, null)).toThrow(UploadError);
  });
});

describe("errors", () => {
  it("rejects a wrong type and an oversized file before sending", () => {
    expect(preflight({ name: "a.svg", type: "image/svg+xml", size: 10 }, "cover", limits)?.code).toBe("invalid_file");
    expect(preflight({ name: "a.gif", type: "image/gif", size: 26 * MB }, "screenshot", limits)?.message).toContain("25 MB");
    expect(preflight({ name: "a.jpg", type: "image/jpeg", size: 10 }, "cover", limits)).toBeNull();
  });

  it("maps failures to whether a retry can help", () => {
    const api = (status: number, code: string) => new ApiError({ status, code, message: code });
    expect(toUploadError(api(422, "upload_verification_failed"))).toMatchObject({ code: "verification_failed", retryable: false });
    const headers = toUploadError(api(422, "upload_headers_mismatch"));
    // The server's own words reach the owner, so a screenshot can be diagnosed.
    expect(headers.message).toBe("upload_headers_mismatch");
    expect(toUploadError(api(503, "boom")).retryable).toBe(true);
    expect(toUploadError(api(400, "bad")).retryable).toBe(false);
    expect(toUploadError(new DOMException("x", "AbortError")).code).toBe("aborted");
    const own = new UploadError("storage", "x", true);
    expect(toUploadError(own)).toBe(own);
  });

  it("only calls a picture or video unreal; other files get the server's sentence", () => {
    const message = "The uploaded file did not match what was announced. Upload it again.";
    const failed = new ApiError({ status: 422, code: "upload_verification_failed", message });
    for (const purpose of ["cover", "client-logo", "portfolio-image", "portfolio-video", "screenshot"] as const) {
      expect(toUploadError(failed, purpose).message).toMatch(/real image or video/);
    }
    expect(toUploadError(failed, "download-file").message).toBe(message);
    expect(toUploadError(failed).message).toBe(message);
  });

  it("passes the server's message for mismatched upload headers through", () => {
    const failed = new ApiError({ status: 422, code: "upload_headers_mismatch", message: "from the server" });
    expect(toUploadError(failed, "download-file")).toMatchObject({ code: "server", message: "from the server", retryable: false });
  });

  it("keeps an upload retryable when the session ended under it", () => {
    const ended = new ApiError({ status: 401, code: "unauthenticated", message: "Sign in to continue." });
    expect(toUploadError(ended, "screenshot")).toMatchObject({ retryable: true });
  });

  it("unwraps the API envelope", () => {
    expect(unwrapEnvelope(200, { ok: true, data: 1 })).toBe(1);
    try {
      unwrapEnvelope(429, { ok: false, error: { code: "locked", message: "m", retryAfterSeconds: 9 } });
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ status: 429, code: "locked", retryAfterSeconds: 9 });
    }
    expect(() => unwrapEnvelope(502, null)).toThrow(ApiError);
  });
});

describe("form bookkeeping", () => {
  it("deletes only files uploaded in this session and not yet saved", () => {
    const remove = vi.fn(async () => {});
    const uploads = createSessionUploads(remove);
    uploads.track({ id: "a" });
    uploads.track({ id: "b" });
    uploads.release("a");
    uploads.discard("a");
    uploads.discard("elsewhere");
    uploads.discardAll();
    expect(remove.mock.calls).toEqual([["b"]]);
  });

  it("adds tags once, trimmed and capped", () => {
    expect(addTags(["Ad"], " ad,  Color   Grading ,x,y", 3, 40)).toEqual(["Ad", "Color Grading", "x"]);
  });
});
