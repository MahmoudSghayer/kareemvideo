import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadFile } from "@/lib/admin/upload";

const limits = { imageBytes: 1e6, videoBytes: 1e6, downloadBytes: 1e6 };
const calls: string[] = [];

/** Just enough XHR for `put`: storage answers every PUT with `status`. */
function storageAnswers(status: number) {
  vi.stubGlobal(
    "XMLHttpRequest",
    class {
      status = status;
      upload = {};
      onload = () => {};
      open() {}
      setRequestHeader() {}
      getResponseHeader() {
        return null;
      }
      send() {
        queueMicrotask(() => this.onload());
      }
    },
  );
}

vi.stubGlobal("fetch", async (url: string) => {
  calls.push(url);
  const asset = { id: "a1" };
  const upload = { mode: "single", url: "http://storage.test/k", headers: { "If-None-Match": "*" } };
  return Response.json({ ok: true, data: url.endsWith("/uploads") ? { asset, upload } : { asset } });
});

const send = () =>
  uploadFile(new File(["x"], "a.zip"), { purpose: "download-file", limits });

afterEach(() => {
  calls.length = 0;
});

describe("single upload", () => {
  it("fails and aborts when the link had already been used", async () => {
    storageAnswers(412);
    await expect(send()).rejects.toMatchObject({
      name: "UploadError",
      code: "storage",
      retryable: true,
      message:
        "This upload link had already been used, so the file was not accepted. Upload it again.",
    });
    expect(calls).toEqual(["/api/admin/uploads", "/api/admin/uploads/a1/abort"]);
  });

  it("completes after a successful PUT", async () => {
    storageAnswers(200);
    await expect(send()).resolves.toEqual({ id: "a1" });
    expect(calls).toEqual(["/api/admin/uploads", "/api/admin/uploads/a1/complete"]);
  });
});
