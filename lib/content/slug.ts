export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_SLUG_LENGTH = 80;

const trimDashes = (value: string) => value.replace(/^-+|-+$/g, "");

/** ASCII slug, or "" when the text has no usable characters (an all-Arabic title, say). */
export function slugify(text: string): string {
  const ascii = text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-");
  return trimDashes(trimDashes(ascii).slice(0, MAX_SLUG_LENGTH));
}

/** `base`, or `base-2`, `base-3`… so that it is not in `taken`. */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = trimDashes(base.slice(0, MAX_SLUG_LENGTH - suffix.length)) + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}
