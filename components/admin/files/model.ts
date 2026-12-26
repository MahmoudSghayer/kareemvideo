import { formatBytes, formatDuration } from "@/lib/admin/format";
import type { AssetAdminDTO } from "@/lib/content/types";

export interface Filters {
  q: string;
  kind: "" | AssetAdminDTO["kind"];
  bucket: "" | "public" | "private";
  /** "broken" is worked out here: the API has no such filter. */
  usage: "all" | "used" | "unused" | "broken";
}

export const NO_FILTERS: Filters = { q: "", kind: "", bucket: "", usage: "all" };
export const PAGE = 24;

export function assetsPath(filters: Filters, cursor?: string): string {
  const params = new URLSearchParams({ limit: String(PAGE) });
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.bucket) params.set("bucket", filters.bucket);
  if (filters.usage === "used" || filters.usage === "unused") params.set("usage", filters.usage);
  if (cursor) params.set("cursor", cursor);
  return `/api/admin/assets?${params}`;
}

/** Every broken file matching the other filters, by walking all pages of the list. */
export async function findBroken(
  filters: Filters,
  get: (path: string) => Promise<{ assets: AssetAdminDTO[]; nextCursor: string | null }>,
): Promise<AssetAdminDTO[]> {
  const found: AssetAdminDTO[] = [];
  let cursor: string | undefined;
  do {
    const page = await get(assetsPath(filters, cursor).replace(`limit=${PAGE}`, "limit=100"));
    found.push(...page.assets.filter((a) => a.broken));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return found;
}

export function measure(asset: AssetAdminDTO): string {
  if (asset.durationSeconds != null) return formatDuration(asset.durationSeconds);
  return asset.width && asset.height ? `${asset.width} × ${asset.height}` : "";
}

export const facts = (asset: AssetAdminDTO) => [formatBytes(asset.sizeBytes), measure(asset)].filter(Boolean).join(" · ");

export const USAGE_LABEL: Record<AssetAdminDTO["usage"][number]["type"], string> = {
  "portfolio-media": "Cut",
  "portfolio-cover": "Cut preview image",
  "client-logo": "Client logo",
  "download-cover": "Download cover",
  "download-file": "Download file",
  "download-screenshot": "Download screenshot",
  "site-hero": "Hero picture",
  "site-grade": "Two moods picture",
  "site-about": "About picture",
};

export const usedIn = (asset: AssetAdminDTO) => [...new Set(asset.usage.map((u) => u.title))].join(", ");
