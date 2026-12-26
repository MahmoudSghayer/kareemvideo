// Makes photos web-sized in the browser, so a 12 MB still never reaches a public card.
//
//   const small = await downscaleImage(file, { maxEdge: 2560 });
import type { UploadPurpose } from "@/lib/storage/file-rules";
import { hasAlpha, isAnimatedImage } from "./image-alpha";

const KEEP_UNDER_BYTES = 1.5 * 1024 * 1024;
const DEFAULT_QUALITY = 0.86;
const RESIZABLE = ["image/jpeg", "image/png", "image/webp"];

export interface DownscaleOptions {
  maxEdge: number;
  quality?: number;
}

/** Fits the longer side into `maxEdge`, never upscaling. */
export function targetSize(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function needsReencode(width: number, height: number, bytes: number, maxEdge: number) {
  return Math.max(width, height) > maxEdge || bytes >= KEEP_UNDER_BYTES;
}

/** See-through PNGs and WebPs keep their format; everything else becomes JPEG. */
export function outputType(sourceType: string, hasTransparency: boolean) {
  if (hasTransparency && sourceType === "image/png") return { mime: "image/png", ext: "png" } as const;
  if (hasTransparency && sourceType === "image/webp") return { mime: "image/webp", ext: "webp" } as const;
  return { mime: "image/jpeg", ext: "jpg" } as const;
}

export function renameFor(name: string, ext: "png" | "jpg" | "webp"): string {
  const stem = name.replace(/\.[^.]*$/, "") || "image";
  const current = name.slice(stem.length + 1).toLowerCase();
  const matches = ext === "jpg" ? current === "jpg" || current === "jpeg" : current === ext;
  return matches ? name : `${stem}.${ext}`;
}

/** Browsers often leave `type` empty for unusual files, so fall back to the extension. */
export function sourceImageType(file: { name: string; type: string }): string | null {
  const byName = /\.jpe?g$/i.test(file.name)
    ? "image/jpeg"
    : /\.png$/i.test(file.name)
      ? "image/png"
      : /\.webp$/i.test(file.name)
        ? "image/webp"
        : null;
  const type = file.type || byName;
  return type && RESIZABLE.includes(type) ? type : null;
}

export async function downscaleImage(
  file: File,
  { maxEdge, quality = DEFAULT_QUALITY }: DownscaleOptions,
): Promise<File> {
  const type = sourceImageType(file);
  if (!type) return file;
  let bitmap: ImageBitmap | null = null;
  try {
    // A canvas holds one frame, so re-encoding would quietly stop the animation.
    if (type !== "image/jpeg" && isAnimatedImage(new Uint8Array(await file.arrayBuffer()), type)) return file;
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (!needsReencode(bitmap.width, bitmap.height, file.size, maxEdge)) return file;
    const { width, height } = targetSize(bitmap.width, bitmap.height, maxEdge);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);
    const out = outputType(type, type !== "image/jpeg" && hasAlpha(context.getImageData(0, 0, width, height).data));
    if (out.mime === "image/jpeg") {
      // Flatten onto white, or any see-through pixel of a WebP would turn black.
      context.globalCompositeOperation = "destination-over";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, width, height);
    }
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, out.mime, quality),
    );
    if (!blob) return file;
    // A browser that cannot write WebP hands back PNG, which keeps the transparency too.
    const ext = blob.type === "image/png" ? "png" : out.ext;
    return new File([blob], renameFor(file.name, ext), {
      type: blob.type,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

export type Prepare = false | ((file: File) => Promise<File>);

const DEFAULTS: Partial<Record<UploadPurpose, DownscaleOptions>> = {
  cover: { maxEdge: 2560 },
  "about-picture": { maxEdge: 2560 },
  screenshot: { maxEdge: 2560 },
  "client-logo": { maxEdge: 800 },
  "hero-picture": { maxEdge: 2560 },
  // Higher quality than usual: these two are on the site to show colour.
  "grade-picture": { maxEdge: 2560, quality: 0.92 },
  "portfolio-image": { maxEdge: 3840, quality: 0.9 },
};

export function prepareForUpload(
  file: File,
  purpose: UploadPurpose,
  prepare?: Prepare,
): Promise<File> {
  if (prepare === false) return Promise.resolve(file);
  if (prepare) return prepare(file);
  const options = DEFAULTS[purpose];
  return options ? downscaleImage(file, options) : Promise.resolve(file);
}
