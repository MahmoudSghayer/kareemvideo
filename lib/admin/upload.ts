// The browser side of the upload protocol (POST /uploads -> PUT -> complete).
//
//   const asset = await uploadFile(file, { purpose: "cover", limits, signal, onProgress });
//
// Components should normally use <UploadField> / <MultiUploadField> instead.
import type { AssetDTO } from "@/lib/storage/assets";
import type { UploadLimits, UploadPurpose } from "@/lib/storage/file-rules";
import { api, isApiError } from "./api";
import {
  aborted,
  createProgressTracker,
  partReceipt,
  partSizeOf,
  preflight,
  putFailure,
  signingBatch,
  toUploadError,
  UploadError,
  type UploadProgress,
} from "./upload-core";

export type { AssetDTO, UploadLimits, UploadPurpose, UploadProgress };
export { UploadError };

const CONCURRENCY = 4;
const SIGN_BATCH = 8;
const PART_RETRIES = 3;
const METADATA_TIMEOUT_MS = 6000;
const PLACEHOLDER_MAX_CHARS = 4000;

export interface UploadMeta {
  width?: number;
  height?: number;
  durationSeconds?: number;
  blurDataUrl?: string;
}

type Instructions =
  | { mode: "single"; url: string; headers: Record<string, string> }
  | { mode: "multipart"; partSize: number; partCount: number };

function canvasFor(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** Dimensions plus a tiny blurred placeholder. Resolves {} for anything undecodable. */
export async function readImageMeta(file: Blob): Promise<UploadMeta> {
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    const scale = Math.min(1, 24 / Math.max(width, height));
    const small = canvasFor(
      bitmap,
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale)),
    );
    bitmap.close();
    const blurDataUrl = small.toDataURL("image/jpeg", 0.6);
    return {
      width,
      height,
      ...(blurDataUrl.length < PLACEHOLDER_MAX_CHARS ? { blurDataUrl } : {}),
    };
  } catch {
    return {};
  }
}

function openVideo(source: Blob | string, event: "loadedmetadata" | "loadeddata") {
  const video = document.createElement("video");
  const url = typeof source === "string" ? source : URL.createObjectURL(source);
  const dispose = () => {
    video.removeAttribute("src");
    video.load();
    if (typeof source !== "string") URL.revokeObjectURL(url);
  };
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out")), METADATA_TIMEOUT_MS);
    video.addEventListener(event, () => (clearTimeout(timer), resolve()), { once: true });
    video.addEventListener("error", () => (clearTimeout(timer), reject(new Error("Unreadable"))), {
      once: true,
    });
  });
  video.muted = true;
  video.playsInline = true;
  video.preload = event === "loadeddata" ? "auto" : "metadata";
  // A remote frame is only readable from a canvas when fetched with CORS.
  if (typeof source === "string" && !source.startsWith("blob:")) video.crossOrigin = "anonymous";
  video.src = url;
  return { video, ready, dispose };
}

/** Resolves {} when the browser cannot read the container in time; the upload continues. */
export async function readVideoMeta(file: Blob): Promise<UploadMeta> {
  const { video, ready, dispose } = openVideo(file, "loadedmetadata");
  try {
    await ready;
    const meta: UploadMeta = {};
    if (video.videoWidth) meta.width = video.videoWidth;
    if (video.videoHeight) meta.height = video.videoHeight;
    if (Number.isFinite(video.duration)) meta.durationSeconds = video.duration;
    return meta;
  } catch {
    return {};
  } finally {
    dispose();
  }
}

/** A JPEG still from a video file or public URL, for use as a cover image. */
export async function captureVideoFrame(source: Blob | string, atSeconds?: number): Promise<Blob> {
  const { video, ready, dispose } = openVideo(source, "loadeddata");
  try {
    await ready;
    const length = Number.isFinite(video.duration) ? video.duration : 0;
    const at = Math.min(atSeconds ?? Math.min(1, length * 0.1), Math.max(0, length - 0.05));
    if (at > 0) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timed out")), METADATA_TIMEOUT_MS);
        video.addEventListener("seeked", () => (clearTimeout(timer), resolve()), { once: true });
        video.currentTime = at;
      });
    }
    const canvas = canvasFor(video, video.videoWidth, video.videoHeight);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("Could not read a frame"))),
        "image/jpeg",
        0.92,
      ),
    );
  } finally {
    dispose();
  }
}

/** XHR because fetch cannot report upload progress. Resolves with the ETag, if readable. */
function put(
  url: string,
  body: Blob,
  headers: Record<string, string>,
  signal: AbortSignal,
  onBytes: (sent: number) => void,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const settle = (finish: () => void) => {
      signal.removeEventListener("abort", onAbort);
      finish();
    };
    xhr.open("PUT", url);
    for (const [name, value] of Object.entries(headers)) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => onBytes(event.loaded);
    xhr.onload = () =>
      settle(() => {
        const failure = putFailure(xhr.status);
        if (failure) reject(failure);
        else resolve(xhr.getResponseHeader("ETag"));
      });
    xhr.onerror = () =>
      settle(() =>
        reject(
          new UploadError(
            "network",
            "The file could not reach storage. Check your connection, or allow uploads from this site on the Security page.",
            true,
          ),
        ),
      );
    xhr.onabort = () => settle(() => reject(aborted()));
    signal.addEventListener("abort", onAbort);
    xhr.send(body);
  });
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    const onAbort = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });

async function putParts(
  file: Blob,
  assetId: string,
  layout: { partSize: number; partCount: number },
  outer: AbortSignal,
  onProgress: (progress: UploadProgress) => void,
): Promise<ReturnType<typeof partReceipt>[]> {
  const { partSize, partCount } = layout;
  const receipts: ReturnType<typeof partReceipt>[] = [];
  const tracker = createProgressTracker(file.size);
  // One part failing for good stops its siblings.
  const stop = new AbortController();
  const forward = () => stop.abort();
  outer.addEventListener("abort", forward);
  if (outer.aborted) stop.abort();

  const urls = new Map<number, Promise<string>>();
  const sign = (from: number) => {
    const numbers = signingBatch(from, partCount, SIGN_BATCH).filter((n) => !urls.has(n));
    const request = api.post<{ parts: { partNumber: number; url: string }[] }>(
      `/api/admin/uploads/${assetId}/parts`,
      { partNumbers: numbers },
      { signal: stop.signal },
    );
    for (const n of numbers) {
      const url = request.then((r) => r.parts.find((p) => p.partNumber === n)!.url);
      url.catch(() => urls.delete(n));
      urls.set(n, url);
    }
  };

  const sendPart = async (n: number) => {
    const size = partSizeOf(n, file.size, partSize);
    const start = (n - 1) * partSize;
    for (let attempt = 0; ; attempt++) {
      try {
        if (!urls.has(n)) sign(n);
        const url = await urls.get(n)!;
        const etag = await put(url, file.slice(start, start + size), {}, stop.signal, (sent) =>
          onProgress(tracker.update(n, sent)),
        );
        receipts.push(partReceipt(n, etag));
        onProgress(tracker.confirm(n, size));
        return;
      } catch (error) {
        onProgress(tracker.reset(n));
        if (stop.signal.aborted || attempt >= PART_RETRIES) throw error;
        // The URL may be what failed (expiry), so sign a fresh one.
        urls.delete(n);
        await wait(500 * 2 ** attempt, stop.signal);
      }
    }
  };

  let next = 1;
  const worker = async () => {
    while (next <= partCount && !stop.signal.aborted) await sendPart(next++);
  };
  try {
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, partCount) }, worker));
    if (outer.aborted) throw aborted();
    return receipts;
  } catch (error) {
    stop.abort();
    throw outer.aborted ? aborted() : error;
  } finally {
    outer.removeEventListener("abort", forward);
  }
}

/** Best effort: removes a half-finished upload, or the finished file if it won the race. */
async function discardUpload(assetId: string): Promise<void> {
  try {
    await api.post(`/api/admin/uploads/${assetId}/abort`, {}, { keepalive: true });
  } catch (error) {
    if (isApiError(error) && error.code === "not_pending") {
      await api.delete(`/api/admin/assets/${assetId}`, { keepalive: true }).catch(() => {});
    }
  }
}

export interface UploadOptions {
  purpose: UploadPurpose;
  /** From useUploadLimits(); lets obviously wrong files fail before any request. */
  limits: UploadLimits;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
}

export async function uploadFile(file: File, options: UploadOptions): Promise<AssetDTO> {
  const { purpose, limits, onProgress = () => {} } = options;
  const signal = options.signal ?? new AbortController().signal;
  const invalid = preflight(file, purpose, limits);
  if (invalid) throw invalid;

  let assetId: string | null = null;
  try {
    // Private download files are never previewed, so their contents are not read.
    const meta =
      purpose === "download-file"
        ? {}
        : file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name)
          ? await readVideoMeta(file)
          : await readImageMeta(file);
    if (signal.aborted) throw aborted();

    // Deliberately not abortable: the id is needed to clean up what the server created.
    const created = await api.post<{ asset: AssetDTO; upload: Instructions }>("/api/admin/uploads", {
      purpose,
      filename: file.name,
      contentType: file.type,
      size: file.size,
      meta,
    });
    assetId = created.asset.id;
    if (signal.aborted) throw aborted();

    const { upload } = created;
    let parts: ReturnType<typeof partReceipt>[] | undefined;
    if (upload.mode === "single") {
      const tracker = createProgressTracker(file.size);
      await put(upload.url, file, upload.headers, signal, (sent) =>
        onProgress(tracker.update(1, sent)),
      );
    } else {
      parts = await putParts(file, assetId, upload, signal, onProgress);
    }
    if (signal.aborted) throw aborted();

    const done = await api.post<{ asset: AssetDTO }>(`/api/admin/uploads/${assetId}/complete`, {
      meta,
      parts,
    });
    if (signal.aborted) throw aborted();
    return done.asset;
  } catch (error) {
    if (assetId) await discardUpload(assetId);
    throw signal.aborted ? aborted() : toUploadError(error, purpose);
  }
}
