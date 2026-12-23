export const MAX_FILENAME_LENGTH = 150;

/**
 * Reduces any client-supplied name to a safe last path segment, or "" when nothing usable is
 * left. Unicode letters survive; separators, control and bidi-override characters do not.
 */
export function sanitizeFilename(name: string): string {
  const base = name.normalize("NFC").split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\p{Cc}\p{Cs}]/gu, " ")
    // Format characters, except the joiners that Arabic, Persian and emoji sequences need.
    .replace(/(?![\u200c\u200d])\p{Cf}/gu, "")
    .replace(/[<>:"|?*]/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "");
  if (!cleaned) return "";

  const dot = cleaned.lastIndexOf(".");
  const stem = Array.from(dot > 0 ? cleaned.slice(0, dot) : cleaned);
  const ext = Array.from(dot > 0 ? cleaned.slice(dot).toLowerCase() : "").slice(0, 20);
  const head = stem.slice(0, MAX_FILENAME_LENGTH - ext.length).join("");
  return head.replace(/[. ]+$/, "") + ext.join("");
}

export function extensionOf(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot > 0 ? filename.slice(dot + 1).toLowerCase() : "";
}

export function buildStorageKey(input: {
  prefix: string;
  folder: string;
  assetId: string;
  filename: string;
}): string {
  const name = sanitizeFilename(input.filename) || "file";
  return `${input.prefix}${input.folder}/${input.assetId}/${name}`;
}
