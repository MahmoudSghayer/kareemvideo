import { describe, expect, it } from "vitest";
import { needsReencode, outputType, prepareForUpload, renameFor, sourceImageType, targetSize } from "@/lib/admin/image-prep";

const MB = 1024 * 1024;

describe("image preparation maths", () => {
  it("fits the long edge and never upscales", () => {
    expect(targetSize(6000, 4000, 2560)).toEqual({ width: 2560, height: 1707 });
    expect(targetSize(4000, 6000, 2560)).toEqual({ width: 1707, height: 2560 });
    expect(targetSize(800, 600, 2560)).toEqual({ width: 800, height: 600 });
    expect(targetSize(10000, 1, 800)).toEqual({ width: 800, height: 1 });
  });

  it("leaves small, light pictures alone", () => {
    expect(needsReencode(800, 600, 1 * MB, 2560)).toBe(false);
    expect(needsReencode(2560, 1440, 1.5 * MB - 1, 2560)).toBe(false);
    expect(needsReencode(2561, 1440, 1000, 2560)).toBe(true);
    expect(needsReencode(800, 600, 1.5 * MB, 2560)).toBe(true);
  });

  it("keeps PNG only when it has transparency", () => {
    expect(outputType("image/png", true)).toEqual({ mime: "image/png", ext: "png" });
    expect(outputType("image/png", false).mime).toBe("image/jpeg");
    expect(outputType("image/jpeg", false).mime).toBe("image/jpeg");
    expect(outputType("image/webp", true)).toEqual({ mime: "image/webp", ext: "webp" });
    expect(outputType("image/webp", false).mime).toBe("image/jpeg");
  });

  it("keeps the base name and matches the extension to the output", () => {
    expect(renameFor("still.PNG", "jpg")).toBe("still.jpg");
    expect(renameFor("still.JPEG", "jpg")).toBe("still.JPEG");
    expect(renameFor("a.b.webp", "jpg")).toBe("a.b.jpg");
    expect(renameFor("logo.png", "png")).toBe("logo.png");
  });

  it("only recognises JPEG, PNG and WebP", () => {
    expect(sourceImageType({ name: "a.jpg", type: "" })).toBe("image/jpeg");
    expect(sourceImageType({ name: "a.gif", type: "image/gif" })).toBeNull();
    expect(sourceImageType({ name: "a.avif", type: "image/avif" })).toBeNull();
  });

  it("passes through untouched when off, or when the purpose has no default", async () => {
    const file = new File(["x"], "a.jpg", { type: "image/jpeg" });
    await expect(prepareForUpload(file, "cover", false)).resolves.toBe(file);
    await expect(prepareForUpload(file, "download-file")).resolves.toBe(file);
    await expect(prepareForUpload(file, "portfolio-video")).resolves.toBe(file);
    // No canvas here, so decoding fails and the original survives.
    await expect(prepareForUpload(file, "cover")).resolves.toBe(file);
  });
});
