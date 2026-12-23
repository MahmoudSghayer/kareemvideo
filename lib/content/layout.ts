export type CardVariant = "feature" | "medium" | "small";

export interface LaidOutCard<T> {
  item: T;
  variant: CardVariant;
  colSpan: 12 | 6 | 4;
  aspect: string;
  revealDelay: number;
  indexLabel: string;
  showCta: boolean;
}

type Shape = Pick<LaidOutCard<unknown>, "variant" | "colSpan" | "aspect">;

const FEATURE: Shape = { variant: "feature", colSpan: 12, aspect: "21 / 9" };
const LONE: Shape = { variant: "medium", colSpan: 12, aspect: "21 / 9" };
const RHYTHM = [2, 3, 2] as const;

function rowSize(remaining: number, row: number): number {
  if (remaining <= 3) return remaining;
  if (remaining === 4) return 2;
  return RHYTHM[row % RHYTHM.length] as number;
}

/**
 * Featured items as full-width cards, then the rest in rows of 2, 3, 2 (repeating) without ever
 * leaving a single card stranded in a row.
 */
export function layoutPortfolio<T extends { isFeatured: boolean }>(
  items: readonly T[],
): LaidOutCard<T>[] {
  const rest = items.filter((item) => !item.isFeatured);
  const cards: [T, Shape][] = items.filter((item) => item.isFeatured).map((i) => [i, FEATURE]);

  let twoUpRows = 0;
  for (let start = 0, row = 0; start < rest.length; row++) {
    const size = rowSize(rest.length - start, row);
    let shape = LONE;
    if (size === 3) shape = { variant: "small", colSpan: 4, aspect: "3 / 4" };
    if (size === 2) {
      shape = { variant: "medium", colSpan: 6, aspect: twoUpRows++ % 2 ? "16 / 9" : "16 / 11" };
    }
    for (const item of rest.slice(start, start + size)) cards.push([item, shape]);
    start += size;
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  return cards.map(([item, shape], index) => ({
    item,
    ...shape,
    // The stagger runs across the whole grid, as on the original page.
    revealDelay: (index % 3) * 60,
    indexLabel:
      shape.variant === "small" ? pad(index + 1) : `${pad(index + 1)} / ${pad(cards.length)}`,
    showCta: shape.variant !== "small",
  }));
}
