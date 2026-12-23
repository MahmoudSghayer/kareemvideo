/** Splits on commas, trims, drops duplicates (ignoring case) and respects the limits. */
export function addTags(current: string[], raw: string, maxTags: number, maxLength: number): string[] {
  const next = [...current];
  for (const piece of raw.split(",")) {
    const tag = piece.trim().replace(/\s+/g, " ").slice(0, maxLength);
    if (!tag || next.length >= maxTags) continue;
    if (!next.some((t) => t.toLowerCase() === tag.toLowerCase())) next.push(tag);
  }
  return next;
}
