const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const power = Math.min(UNITS.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** power;
  const digits = power === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits).replace(/\.0$/, "")} ${UNITS[power]}`;
}

/** 00:42, 01:24, 1:02:03 */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const pad = (n: number) => String(n).padStart(2, "0");
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return `${hours ? `${hours}:` : ""}${pad(minutes)}:${pad(total % 60)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const clock = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const day = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;

/** "22 Dec 2026, 23:41" in the viewer's time zone. */
export function formatDateTime(value: string | Date): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${day(d)} ${d.getFullYear()}, ${clock(d)}`;
}

/** "Today 14:02" or "22 Dec 23:41", for dense lists. */
export function formatStamp(value: string | Date, now = new Date()): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  if (d.toDateString() === now.toDateString()) return `Today ${clock(d)}`;
  const year = d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`;
  return `${day(d)}${year} ${clock(d)}`;
}

export function formatRelativeTime(value: string | Date, now = new Date()): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const seconds = Math.round((now.getTime() - d.getTime()) / 1000);
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86_400) return plural(Math.floor(seconds / 3600), "hour");
  if (seconds < 7 * 86_400) return plural(Math.floor(seconds / 86_400), "day");
  if (seconds < 30 * 86_400) return plural(Math.floor(seconds / (7 * 86_400)), "week");
  return d.getFullYear() === now.getFullYear() ? day(d) : `${day(d)} ${d.getFullYear()}`;
}

export type DeviceKind = "phone" | "tablet" | "laptop" | "desktop";

export function deviceKind(userAgent: string | null): DeviceKind {
  const ua = userAgent ?? "";
  if (/iPhone|Android.+Mobile|Windows Phone/.test(ua)) return "phone";
  if (/iPad|Android/.test(ua)) return "tablet";
  if (/Macintosh|CrOS/.test(ua)) return "laptop";
  return "desktop";
}

/** "Chrome on macOS" */
export function summariseUserAgent(userAgent: string | null): string {
  const ua = userAgent ?? "";
  const first = (table: [RegExp, string][]) => table.find(([pattern]) => pattern.test(ua))?.[1];
  const browser = first([
    [/Edg(e|A|iOS)?\//, "Edge"],
    [/OPR\/|Opera/, "Opera"],
    [/SamsungBrowser\//, "Samsung Internet"],
    [/Firefox\/|FxiOS\//, "Firefox"],
    [/Chrome\/|CriOS\//, "Chrome"],
    [/Safari\//, "Safari"],
  ]);
  const system = first([
    [/iPhone/, "iPhone"],
    [/iPad/, "iPad"],
    [/Android/, "Android"],
    [/Windows/, "Windows"],
    [/Mac OS X|Macintosh/, "macOS"],
    [/CrOS/, "ChromeOS"],
    [/Linux/, "Linux"],
  ]);
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown device";
}
