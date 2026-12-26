// The pure half of the browser uploader, kept apart so it can be tested without a DOM.
import {
  PURPOSE_RULES,
  validateUpload,
  type FileRuleError,
  type UploadLimits,
  type UploadPurpose,
} from "@/lib/storage/file-rules";
import { isApiError } from "./api";
import { formatBytes } from "./format";

export type UploadErrorCode =
  | "aborted"
  | "invalid_file"
  | "verification_failed"
  | "network"
  | "storage"
  | "server";

export class UploadError extends Error {
  constructor(
    readonly code: UploadErrorCode,
    message: string,
    /** Whether sending the same bytes again could work. */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "UploadError";
  }
}

export const aborted = () => new UploadError("aborted", "Upload cancelled.", false);

const limitFor = (purpose: UploadPurpose, limits: UploadLimits) =>
  limits[PURPOSE_RULES[purpose].limit];

export function extensionsFor(purpose: UploadPurpose): string[] {
  return Object.keys(PURPOSE_RULES[purpose].types);
}

export const acceptFor = (purpose: UploadPurpose): string =>
  extensionsFor(purpose)
    .map((ext) => `.${ext}`)
    .join(",");

function describeTypes(purpose: UploadPurpose): string {
  if (purpose === "download-file") return "an archive, app, preset, LUT, document or media file";
  const names = extensionsFor(purpose)
    .filter((ext) => ext !== "jpeg")
    .map((ext) => ext.toUpperCase());
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} or ${names.at(-1)}` : names.join("");
}

/** "MP4, WEBM, MOV or M4V up to 2 GB" */
export function describeAccept(purpose: UploadPurpose, limits: UploadLimits): string {
  const types =
    purpose === "download-file"
      ? "Archives, apps, presets, LUTs, documents and media"
      : describeTypes(purpose);
  return `${types} up to ${formatBytes(limitFor(purpose, limits))}`;
}

export function fileRuleMessage(
  error: FileRuleError,
  purpose: UploadPurpose,
  limits: UploadLimits,
): string {
  switch (error) {
    case "unsupported_type":
      return `That file type is not allowed here. Use ${describeTypes(purpose)}.`;
    case "mime_mismatch":
      return "The file's type does not match its extension.";
    case "too_large":
      return `That file is too large. The limit is ${formatBytes(limitFor(purpose, limits))}.`;
    case "empty_file":
      return "That file is empty.";
    case "bad_filename":
      return "That file name cannot be used. Rename the file and try again.";
  }
}

export function preflight(
  file: { name: string; type: string; size: number },
  purpose: UploadPurpose,
  limits: UploadLimits,
): UploadError | null {
  const result = validateUpload(
    { purpose, filename: file.name, contentType: file.type, size: file.size },
    limits,
  );
  if (result.ok) return null;
  return new UploadError("invalid_file", fileRuleMessage(result.error, purpose, limits), false);
}

export function partSizeOf(partNumber: number, fileSize: number, partSize: number): number {
  return Math.max(0, Math.min(partSize, fileSize - (partNumber - 1) * partSize));
}

/** Why storage did not take a PUT, or null when it did. */
export function putFailure(status: number): UploadError | null {
  if (status >= 200 && status < 300) return null;
  // Single links are create-once and each is sent once, so somebody else's bytes are there.
  const message =
    status === 412
      ? "This upload link had already been used, so the file was not accepted. Upload it again."
      : `Storage refused the file (HTTP ${status}).`;
  return new UploadError("storage", message, true);
}

/** What `complete` needs for each part, so a part replaced in storage is noticed. */
export function partReceipt(partNumber: number, etag: string | null) {
  if (etag) return { partNumber, etag };
  throw new UploadError(
    "storage",
    "Storage did not confirm a part. Allow uploads from this site on the Security page.",
    false,
  );
}

/** The next part numbers to sign, starting at `from`. */
export function signingBatch(from: number, partCount: number, batch: number): number[] {
  const length = Math.max(0, Math.min(batch, partCount - from + 1));
  return Array.from({ length }, (_, i) => from + i);
}

export interface UploadProgress {
  loaded: number;
  total: number;
  fraction: number;
  bytesPerSecond: number | null;
  remainingSeconds: number | null;
}

const SPEED_WINDOW_MS = 4000;

/** Confirmed parts plus bytes in flight, with a sliding-window speed estimate. */
export function createProgressTracker(total: number, now: () => number = () => Date.now()) {
  let confirmed = 0;
  const inFlight = new Map<number, number>();
  const samples: { at: number; loaded: number }[] = [{ at: now(), loaded: 0 }];

  const snapshot = (): UploadProgress => {
    let loaded = confirmed;
    inFlight.forEach((bytes) => (loaded += bytes));
    loaded = Math.min(loaded, total);
    const at = now();
    samples.push({ at, loaded });
    while (samples.length > 2 && at - samples[0]!.at > SPEED_WINDOW_MS) samples.shift();
    const first = samples[0]!;
    const elapsed = (at - first.at) / 1000;
    const moved = loaded - first.loaded;
    const speed = elapsed >= 0.5 && moved > 0 ? moved / elapsed : null;
    return {
      loaded,
      total,
      fraction: total ? loaded / total : 0,
      bytesPerSecond: speed,
      remainingSeconds: speed ? (total - loaded) / speed : null,
    };
  };

  return {
    /** `bytes` sent so far of part `key`. */
    update(key: number, bytes: number): UploadProgress {
      inFlight.set(key, bytes);
      return snapshot();
    },
    confirm(key: number, bytes: number): UploadProgress {
      inFlight.delete(key);
      confirmed += bytes;
      return snapshot();
    },
    reset(key: number): UploadProgress {
      inFlight.delete(key);
      return snapshot();
    },
  };
}

/** `purpose` is what was being uploaded: it decides what a failed check can honestly say. */
export function toUploadError(error: unknown, purpose?: UploadPurpose): UploadError {
  if (error instanceof UploadError) return error;
  if ((error as { name?: string } | null)?.name === "AbortError") return aborted();
  if (isApiError(error)) {
    if (error.code === "upload_verification_failed") {
      return new UploadError(
        "verification_failed",
        // Only pictures and videos have their contents read; other files are checked by size.
        purpose && purpose !== "download-file"
          ? "That file isn't a real image or video. Export it again and retry."
          : error.message,
        false,
      );
    }
    if (error.code === "unauthenticated") {
      return new UploadError("server", "Your session ended before this finished. Sign in, then try again.", true);
    }
    if (error.code === "network_error") return new UploadError("network", error.message, true);
    if (error.code === "storage_not_configured") {
      return new UploadError(
        "server",
        "File storage is not connected yet. Check System status on the Security page.",
        false,
      );
    }
    // 4xx means the request itself was refused; repeating it cannot help.
    return new UploadError("server", error.message, error.status >= 500);
  }
  return new UploadError("server", "The upload failed. Try again.", true);
}
