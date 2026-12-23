// Pure rules shared by the content screens (no DOM, no React), so they can be unit tested.
import { PALETTES, type PaletteKey } from "@/lib/content/palettes";
import type { MediaType, PortfolioItemDTO } from "@/lib/content/types";

export type StatusFilter = "all" | "published" | "draft" | "hidden";
/** "all", "none" (uncategorised) or a category id. */
export type CategoryFilter = string;

export interface CutFilters {
  q: string;
  status: StatusFilter;
  category: CategoryFilter;
  missingCover: boolean;
}

export const matchesStatus = (item: PortfolioItemDTO, status: StatusFilter): boolean =>
  status === "all" ||
  (status === "published" && item.publicState === "live") ||
  (status === "draft" && item.publicState === "draft") ||
  (status === "hidden" && item.publicState === "hidden_category");

export function filterCuts(items: PortfolioItemDTO[], filters: CutFilters): PortfolioItemDTO[] {
  const q = filters.q.trim().toLowerCase();
  return items.filter(
    (item) =>
      matchesStatus(item, filters.status) &&
      (filters.category === "all" ||
        (filters.category === "none" ? item.categoryId === null : item.categoryId === filters.category)) &&
      (!filters.missingCover || !item.hasPreview) &&
      (!q || [item.title, item.metaLine ?? "", ...item.tags].some((text) => text.toLowerCase().includes(q))),
  );
}

export const paletteBackground = (key: PaletteKey): string => `${PALETTES[key].grade},${PALETTES[key].bg}`;

/** The picture that stands for a cut; an image cut stands for itself. */
export function previewUrl(item: Pick<PortfolioItemDTO, "cover" | "media" | "mediaType">): string | null {
  return item.cover?.url ?? (item.mediaType === "image" ? (item.media?.url ?? null) : null);
}

/** "gwm_tank-700.final.mp4" -> "Gwm Tank 700.final" */
export function titleFromFilename(name: string): string {
  const stem = name.replace(/\.[^.]*$/, "");
  const words = stem.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  // Words that already carry a capital (BMW, iPhone) are left as written.
  const titled = words.replace(/(^| )([^ ]+)/g, (_, space: string, word: string) =>
    space + (word === word.toLowerCase() ? word.charAt(0).toUpperCase() + word.slice(1) : word),
  );
  return titled.slice(0, 140).trim() || "Untitled cut";
}

export function mediaTypeOfFile(file: { name: string; type: string }): Exclude<MediaType, "link"> | null {
  if (file.type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name)) return "video";
  if (file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif)$/i.test(file.name)) return "image";
  return null;
}

/** Puts `ids` into their new relative order, leaving every other item in its slot. */
export function applyOrder<T extends { id: string }>(items: T[], ids: string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const moving = new Set(ids);
  let next = 0;
  return items.map((item) => (moving.has(item.id) ? byId.get(ids[next++]!)! : item));
}

const BULK_PAST: Record<string, string> = {
  publish: "published",
  unpublish: "unpublished",
  delete: "deleted",
  "set-category": "moved",
  feature: "featured",
  unfeature: "unfeatured",
};

/** "2 published · 1 skipped — it has no video yet" */
export function bulkSummary(
  action: string,
  result: { updated: number; skipped: { id: string; reason: string }[] },
  items: Pick<PortfolioItemDTO, "id" | "mediaType">[],
): string {
  const done = `${result.updated} ${BULK_PAST[action] ?? "updated"}`;
  if (result.skipped.length === 0) return done;
  const reasons = new Set(
    result.skipped.map(({ id, reason }) => {
      if (reason === "not_found") return "no longer exists";
      if (reason !== "not_publishable") return reason.replace(/_/g, " ");
      const type = items.find((item) => item.id === id)?.mediaType;
      return type ? `has no ${type === "link" ? "link" : type} yet` : "is missing its file";
    }),
  );
  const subject = result.skipped.length === 1 ? "it" : "each";
  return `${done} · ${result.skipped.length} skipped — ${subject} ${[...reasons].join(" or ")}`;
}

export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

/** 00:01:12 for a scrub position, counted at 30 frames a second: "00:01.12". */
export function timecode(seconds: number): string {
  const frames = Math.max(0, Math.round(seconds * 30));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(frames / 1800))}:${pad(Math.floor(frames / 30) % 60)}:${pad(frames % 30)}`;
}
