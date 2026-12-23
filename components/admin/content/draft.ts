// The editor's form state and what of it has to be sent. Pure, so it can be unit tested.
import { DEFAULT_PALETTE } from "@/lib/content/palettes";
import type { AssetDTO, MediaType, PaletteKey, PortfolioItemDTO } from "@/lib/content/types";

export interface CutDraft {
  mediaType: MediaType;
  /** Kept per type, so switching back and forth loses nothing before saving. */
  files: { video: AssetDTO | null; image: AssetDTO | null };
  cover: AssetDTO | null;
  externalUrl: string;
  title: string;
  metaLine: string;
  badge: string;
  tags: string[];
  description: string;
  slug: string;
  palette: PaletteKey;
  categoryId: string | null;
  isFeatured: boolean;
}

export function draftFrom(item: PortfolioItemDTO | null): CutDraft {
  return {
    mediaType: item?.mediaType ?? "video",
    files: {
      video: item?.mediaType === "video" ? item.media : null,
      image: item?.mediaType === "image" ? item.media : null,
    },
    cover: item?.cover ?? null,
    externalUrl: item?.externalUrl ?? "",
    title: item?.title ?? "",
    metaLine: item?.metaLine ?? "",
    badge: item?.badge ?? "",
    tags: item?.tags ?? [],
    description: item?.description ?? "",
    slug: item?.slug ?? "",
    palette: item?.palette ?? DEFAULT_PALETTE,
    categoryId: item?.categoryId ?? null,
    isFeatured: item?.isFeatured ?? false,
  };
}

export const mediaOf = (draft: CutDraft): AssetDTO | null =>
  draft.mediaType === "link" ? null : draft.files[draft.mediaType];

export function payloadOf(draft: CutDraft) {
  const text = (value: string) => value.trim() || null;
  return {
    title: draft.title.trim(),
    mediaType: draft.mediaType,
    mediaAssetId: mediaOf(draft)?.id ?? null,
    coverAssetId: draft.cover?.id ?? null,
    externalUrl: text(draft.externalUrl),
    metaLine: text(draft.metaLine),
    badge: text(draft.badge),
    tags: draft.tags,
    description: text(draft.description),
    palette: draft.palette,
    categoryId: draft.categoryId,
    isFeatured: draft.isFeatured,
    ...(draft.slug.trim() ? { slug: draft.slug.trim() } : {}),
  };
}

export type CutPayload = ReturnType<typeof payloadOf>;

/** Only what differs from the saved cut. */
export function changesFrom(draft: CutDraft, item: PortfolioItemDTO | null): Partial<CutPayload> {
  const next = payloadOf(draft);
  const saved = payloadOf(draftFrom(item));
  const changed = (Object.keys(next) as (keyof CutPayload)[]).filter(
    (key) => JSON.stringify(next[key]) !== JSON.stringify(saved[key]),
  );
  const out = Object.fromEntries(changed.map((key) => [key, next[key]])) as Partial<CutPayload>;
  // The server drops the old file on a type change; say which one replaces it.
  if (out.mediaType) out.mediaAssetId = next.mediaAssetId;
  return out;
}

/** What still stops the draft from being published. */
export function missingToPublish(draft: CutDraft): string[] {
  const missing: string[] = [];
  if (!draft.title.trim()) missing.push("Give the cut a title.");
  if (draft.mediaType === "link") {
    if (!draft.externalUrl.trim()) missing.push("A link cut needs its link.");
  } else if (!mediaOf(draft)) {
    missing.push(draft.mediaType === "video" ? "A video cut needs its video." : "An image cut needs its image.");
  }
  return missing;
}
