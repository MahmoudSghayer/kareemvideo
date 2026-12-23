import type { I18nKey, Lang } from "@/lib/i18n";
import type { PublicDownloadCard } from "@/lib/content/types";

export type Translate = (key: I18nKey) => string;

export function formatBytes(bytes: number): string {
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1023.95 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  // A real file never reads as "0.0 KB".
  return `${Math.max(value, bytes > 0 ? 0.1 : 0).toFixed(1)} ${units[unit]}`;
}

/** "12 Dec 2026". UTC, so the server and every visitor print the same day. */
export function formatDate(iso: string, lang: Lang): string {
  const date = new Date(iso);
  if (lang === "ar") {
    return new Intl.DateTimeFormat("ar-EG", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  }
  const month = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(date);
  return `${date.getUTCDate()} ${month} ${date.getUTCFullYear()}`;
}

export function countText(count: number, lang: Lang, t: Translate): string {
  if (count === 1) return t("dl_count_one");
  const compact = new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(count);
  return t("dl_count").replace("{n}", compact);
}

export const versionLabel = (version: string) => `v${version.replace(/^v(?=\d)/i, "")}`;

/** "ZIP" reads as ".ZIP"; a label that is already a phrase is left alone. */
export const dottedType = (label: string) => (/^[a-z0-9]{1,8}$/i.test(label) ? `.${label}` : label);

export const metaLine = (version: NonNullable<PublicDownloadCard["currentVersion"]>, type: string) =>
  `${versionLabel(version.version)} · ${formatBytes(version.totalSizeBytes)} · ${type}`;

export const fileHref = (fileId: string) => `/api/downloads/file/${fileId}`;
