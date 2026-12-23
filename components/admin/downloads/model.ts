// Pure rules of the download screens (unit-tested).
import type { Tone } from "@/components/admin/ui/Badge";
import type { CategoryDTO, DownloadDetailDTO, DownloadDTO } from "@/lib/content/types";

export type StatusFilter = "all" | "published" | "draft" | "hidden" | "no_files";

export function matchesStatus(item: DownloadDTO, filter: StatusFilter): boolean {
  if (filter === "all") return true;
  if (filter === "draft") return item.publicState === "draft";
  if (filter === "hidden") return item.publicState === "hidden_category";
  // "published" is the chip labelled Live: what a visitor can actually get.
  if (filter === "no_files") return item.publicState === "no_files";
  return item.publicState === "live";
}

export function statusView(item: DownloadDTO, category: CategoryDTO | undefined): { label: string; tone: Tone; dot: boolean } {
  switch (item.publicState) {
    case "live":
      return { label: "Live", tone: "teal", dot: true };
    case "no_files":
      return { label: "No files yet", tone: "danger", dot: true };
    case "hidden_category":
      return { label: `Hidden · ${category?.name ?? "category"}`, tone: "amber", dot: false };
    default:
      return { label: "Draft", tone: "neutral", dot: false };
  }
}

/** The last number in the version goes up by one ("1.9" -> "1.10", "v2" -> "v3"), skipping taken ones. */
export function nextVersion(current: string | undefined, taken: string[] = []): string {
  if (!current) return "1.0";
  const used = new Set(taken.map((v) => v.toLowerCase()));
  const match = /^(.*?)(\d+)(\D*)$/.exec(current);
  if (!match) return `${current}.1`;
  const [, head = "", digits = "0", tail = ""] = match;
  let n = Number(digits);
  let next: string;
  do {
    next = `${head}${String(++n).padStart(digits.length, "0")}${tail}`;
  } while (used.has(next.toLowerCase()));
  return next;
}

/** "1.2" reads as "v1.2"; "v2" and "Beta" stay as written. */
export const versionLabel = (version: string) => (/^\d/.test(version) ? `v${version}` : version);

/** What the site prints when the label is left empty. */
export function derivedTypeLabel(download: DownloadDetailDTO): string {
  // As lib/content/public.ts picks it: only servable files, and an older version stands in.
  const listed = download.versions
    .map((v) => ({ isCurrent: v.isCurrent, files: v.files.filter((f) => !f.asset.broken) }))
    .filter((v) => v.files.length > 0);
  const current = listed.find((v) => v.isCurrent) ?? listed[0];
  const main = current?.files.find((f) => f.isPrimary) ?? current?.files[0];
  return main?.asset.ext.toUpperCase() ?? "FILE";
}

/** Why publishing is not possible yet, in the owner's words; empty when it is. */
export function publishBlockers(download: DownloadDetailDTO): string[] {
  const current = download.versions.find((v) => v.isCurrent);
  if (!current) return ["Add a version with at least one file."];
  if (current.files.length === 0) return [`Add a file to ${versionLabel(current.version)}, the current version.`];
  return [];
}

export interface DetailsForm {
  title: string;
  slug: string;
  summary: string;
  description: string;
  fileTypeLabel: string;
  tags: string[];
  categoryId: string;
  coverId: string;
  isFeatured: boolean;
  docsUrl: string;
  githubUrl: string;
}

export function toForm(d: DownloadDTO): DetailsForm {
  return {
    title: d.title,
    slug: d.slug,
    summary: d.summary ?? "",
    description: d.description ?? "",
    fileTypeLabel: d.fileTypeLabel ?? "",
    tags: d.tags,
    categoryId: d.categoryId ?? "",
    coverId: d.cover?.id ?? "",
    isFeatured: d.isFeatured,
    docsUrl: d.docsUrl ?? "",
    githubUrl: d.githubUrl ?? "",
  };
}

export const sameForm = (a: DetailsForm, b: DetailsForm) => JSON.stringify(a) === JSON.stringify(b);

/** Only what changed, in the shape PATCH /downloads/:id takes. */
export function toPatch(saved: DetailsForm, form: DetailsForm): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(form) as (keyof DetailsForm)[]) {
    if (JSON.stringify(saved[key]) === JSON.stringify(form[key])) continue;
    if (key === "coverId") patch.coverAssetId = form.coverId || null;
    else if (key === "categoryId") patch.categoryId = form.categoryId || null;
    else patch[key] = form[key];
  }
  return patch;
}

// The server's rules (schemas.ts), repeated here: importing zod into the page trips the CSP's eval ban.
export const MAX_SCREENSHOTS = 12;

function isWebAddress(value: string): boolean {
  if (/[\x00-\x20\x7f\\]/.test(value) || !/^https?:\/\/[^/?#\\@]/i.test(value)) return false;
  try {
    const { hostname, username, password } = new URL(value);
    return hostname !== "" && username === "" && password === "";
  } catch {
    return false;
  }
}

export const urlError = (value: string): string | undefined =>
  value.trim() === "" || isWebAddress(value.trim()) ? undefined : "Must be a full http:// or https:// address";
