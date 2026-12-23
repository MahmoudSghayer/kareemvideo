/**
 * The order to show after a reorder, while the parent may or may not have updated `items`.
 *
 * `base` is the order `items` had when the user dragged and `wanted` is what they made of it.
 * Returns null once the parent has moved things itself, which then wins. Items added or removed
 * meanwhile do not count as moving: they keep their places.
 */
export function applyOrder(ids: string[], base: string[], wanted: string[]): string[] | null {
  const present = new Set(ids);
  const known = new Set(base);
  const common = ids.filter((id) => known.has(id));
  if (common.join("\n") !== base.filter((id) => present.has(id)).join("\n")) return null;
  const queue = wanted.filter((id) => present.has(id));
  let next = 0;
  return ids.map((id) => (known.has(id) ? queue[next++]! : id));
}
