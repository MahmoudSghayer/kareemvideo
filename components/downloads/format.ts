import type { I18nKey, Lang } from "@/lib/i18n";
import type { PublicDownloadCard } from "@/lib/content/types";

export type Translate = (key: I18nKey) => string;

// Western digits in Arabic too, as sizes and version numbers already are.
const AR_LOCALE = "ar-EG-u-nu-latn";
const arabicPlurals = new Intl.PluralRules("ar");
const ARABIC_COUNT: Partial<Record<Intl.LDMLPluralRule, I18nKey>> = {
  one: "dl_count_one",
  two: "dl_count_two",
  few: "dl_count_few",
  many: "dl_count_many",
};

export function countKey(count: number, lang: Lang): I18nKey {
  if (lang !== "ar") return count === 1 ? "dl_count_one" : "dl_count";
  // From 1000 the number reads "1.2 thousand", and the noun follows the thousand.
  return (count < 1000 && ARABIC_COUNT[arabicPlurals.select(count)]) || "dl_count";
}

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
    return new Intl.DateTimeFormat(AR_LOCALE, {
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
  // Under 1000 the compact form is the digits themselves, and building the first formatter
  // loads locale data: tens of milliseconds on a phone, in the middle of hydration.
  const compact =
    count < 1000
      ? String(count)
      : new Intl.NumberFormat(lang === "ar" ? AR_LOCALE : "en-US", {
          notation: "compact",
          maximumFractionDigits: 1,
        }).format(count);
  return t(countKey(count, lang)).replace("{n}", compact);
}

export const versionLabel = (version: string) => `v${version.replace(/^v(?=\d)/i, "")}`;

/** "ZIP" reads as ".ZIP"; a label that is already a phrase is left alone. */
export const dottedType = (label: string) => (/^[a-z0-9]{1,8}$/i.test(label) ? `.${label}` : label);

export const metaLine = (version: NonNullable<PublicDownloadCard["currentVersion"]>, type: string) =>
  `${versionLabel(version.version)}\u00a0· ${formatBytes(version.totalSizeBytes)}\u00a0· ${type}`;

export const fileHref = (fileId: string) => `/api/downloads/file/${fileId}`;
