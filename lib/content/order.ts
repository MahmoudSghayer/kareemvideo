/**
 * The full list after re-ordering `moved` among themselves: each keeps one of the positions that
 * the moved set occupied, so items that were filtered out of the request do not move.
 * Returns null when `moved` repeats an id or names one that is not in `all`.
 */
export function applySubsetOrder(all: string[], moved: string[]): string[] | null {
  const set = new Set(moved);
  if (set.size !== moved.length) return null;
  const known = new Set(all);
  if (moved.some((id) => !known.has(id))) return null;
  let next = 0;
  return all.map((id) => (set.has(id) ? (moved[next++] as string) : id));
}
