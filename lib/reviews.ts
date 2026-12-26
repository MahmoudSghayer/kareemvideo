// What the viewer's reviews area knows about /api/cuts/[slug]/reviews, without React.
import type { I18nKey, Lang } from "@/lib/i18n";

export const MAX_COMMENT = 1000;
export const MAX_AUTHOR = 60;

export interface Review {
  id: string | number;
  rating: number;
  comment: string;
  authorName: string | null;
  createdAt: string;
}

export interface Reviews {
  enabled: boolean;
  average: number | null;
  count: number;
  reviews: Review[];
}

/** What this browser last sent for a cut: sending again replaces it, so editing starts from all of it. */
export interface OwnReview {
  rating: number;
  comment: string;
  authorName: string;
}

export type Field = "rating" | "comment" | "authorName";
export type SendResult =
  | { status: "approved" | "pending" }
  /** A key to translate, or the server's own words where no translation fits. */
  | { error: I18nKey | { text: string } }
  | { field: Field };

const url = (slug: string) => `/api/cuts/${encodeURIComponent(slug)}/reviews`;
const storageKey = (slug: string) => `ka_review:${slug}`;

export async function loadReviews(slug: string, signal?: AbortSignal): Promise<Reviews> {
  const res = await fetch(url(slug), { signal, cache: "no-store" });
  const body = (await res.json()) as { ok?: boolean; data?: Reviews };
  if (!res.ok || !body.ok || !body.data) throw new Error(`reviews ${res.status}`);
  return body.data;
}

const VISITOR_KEY = "ka_visitor";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function makeUuid(): string {
  // randomUUID needs a secure context, which a phone reading a dev server over http is not.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

/** One id for this browser, so that two phones behind one carrier address keep separate reviews. */
function visitorId(): string | undefined {
  try {
    const kept = localStorage.getItem(VISITOR_KEY);
    if (kept && UUID.test(kept)) return kept;
    const made = makeUuid();
    localStorage.setItem(VISITOR_KEY, made);
    return made;
  } catch {
    return undefined;
  }
}

function refusal(status: number): I18nKey | null {
  if (status === 429) return "rev_err_rate";
  if (status === 403) return "rev_err_off";
  if (status === 400 || status === 413 || status === 422) return "rev_err_check";
  if (status === 404 || status >= 500) return "rev_err_send";
  return null;
}

export async function sendReview(slug: string, review: OwnReview, lang: Lang, website: string): Promise<SendResult> {
  try {
    const res = await fetch(url(slug), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        rating: review.rating,
        comment: review.comment.trim() || undefined,
        authorName: review.authorName.trim() || undefined,
        lang,
        website,
        visitorId: visitorId(),
      }),
    });
    const body = (await res.json().catch(() => null)) as
      | { ok?: boolean; data?: { status?: string }; error?: unknown; field?: unknown }
      | null;
    if (!res.ok || !body?.ok) {
      const { field, error } = body ?? {};
      if (field === "rating" || field === "comment" || field === "authorName") return { field };
      const own = refusal(res.status);
      return { error: own ?? (typeof error === "string" && error ? { text: error } : "rev_err_send") };
    }
    return { status: body.data?.status === "approved" ? "approved" : "pending" };
  } catch {
    return { error: "rev_err_send" };
  }
}

/** Storage can be refused (private windows, blocked cookies): the form then just starts empty. */
export function readOwnReview(slug: string): OwnReview | null {
  try {
    const own = JSON.parse(localStorage.getItem(storageKey(slug)) ?? "null") as Partial<OwnReview> | null;
    const rating = own?.rating;
    if (!Number.isInteger(rating) || rating! < 1 || rating! > 5) return null;
    return { rating: rating!, comment: String(own!.comment ?? ""), authorName: String(own!.authorName ?? "") };
  } catch {
    return null;
  }
}

export function rememberOwnReview(slug: string, review: OwnReview) {
  try {
    localStorage.setItem(storageKey(slug), JSON.stringify(review));
  } catch {}
}

/** The text for a number, in the plural form its language wants. */
export function countText(
  t: (key: I18nKey) => string,
  lang: Lang,
  base: "rev_count" | "rev_stars" | "rev_rated",
  n: number
): string {
  const form = new Intl.PluralRules(lang).select(n);
  const key = (form === "other" || form === "zero" ? base : `${base}_${form}`) as I18nKey;
  return t(key).replace("{n}", String(n));
}

const AGES: [unit: Intl.RelativeTimeFormatUnit, seconds: number][] = [
  ["year", 31536000],
  ["month", 2592000],
  ["week", 604800],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
];

export function relativeDate(iso: string, lang: Lang, now = Date.now()): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const age = Math.max(0, (now - then) / 1000);
  const [unit, seconds] = AGES.find(([, s]) => age >= s) ?? ["second", Infinity];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(-Math.floor(age / seconds), unit);
}
