import { describe, expect, it } from "vitest";
import { DEFAULT_PORTFOLIO_ITEMS } from "@/lib/content/defaults";
import { layoutPortfolio } from "@/lib/content/layout";
import { projects } from "@/lib/projects";

const items = (plain: number, featured = 0) => [
  ...Array.from({ length: plain }, (_, i) => ({ id: `p${i}`, isFeatured: false })),
  ...Array.from({ length: featured }, (_, i) => ({ id: `f${i}`, isFeatured: true })),
];

/** Spans of each row, rows closing at 12. */
function rows(spans: number[]) {
  const result: number[][] = [];
  let row: number[] = [];
  for (const span of spans) {
    row.push(span);
    const total = row.reduce((a, b) => a + b, 0);
    expect(total).toBeLessThanOrEqual(12);
    if (total === 12) {
      result.push(row);
      row = [];
    }
  }
  expect(row).toEqual([]);
  return result.map((r) => r.join("+"));
}

describe("layoutPortfolio", () => {
  it("reproduces today's page for the seeded content", () => {
    const cards = layoutPortfolio(DEFAULT_PORTFOLIO_ITEMS);
    expect(cards.map((c) => c.item.slug)).toEqual(projects.map((p) => p.id));
    cards.forEach((card, i) => {
      const project = projects[i]!;
      expect(card).toMatchObject({
        variant: project.variant,
        colSpan: project.colSpan,
        aspect: project.aspect,
        revealDelay: project.rd,
        indexLabel: project.index,
        showCta: project.cta,
      });
    });
  });

  it.each([
    [0, []],
    [1, ["12"]],
    [2, ["6+6"]],
    [3, ["4+4+4"]],
    [4, ["6+6", "6+6"]],
    [5, ["6+6", "4+4+4"]],
    [6, ["6+6", "6+6", "6+6"]],
    [7, ["6+6", "4+4+4", "6+6"]],
    [9, ["6+6", "4+4+4", "6+6", "6+6"]],
    [10, ["6+6", "4+4+4", "6+6", "4+4+4"]],
  ])("never strands a card with %i plain items", (count, expected) => {
    const cards = layoutPortfolio(items(count));
    expect(cards).toHaveLength(count);
    const actual = rows(cards.map((c) => c.colSpan));
    expect(actual).toEqual(expected);
  });

  it("keeps every row full for any number of items", () => {
    for (let count = 0; count <= 40; count++) rows(layoutPortfolio(items(count)).map((c) => c.colSpan));
  });

  it("puts a lone card across the row as a wide medium card", () => {
    expect(layoutPortfolio(items(1))[0]).toMatchObject({
      variant: "medium",
      colSpan: 12,
      aspect: "21 / 9",
      showCta: true,
      indexLabel: "01 / 01",
    });
  });

  it("alternates the two-up aspect", () => {
    const aspects = layoutPortfolio(items(6)).map((c) => c.aspect);
    expect(aspects).toEqual(["16 / 11", "16 / 11", "16 / 9", "16 / 9", "16 / 11", "16 / 11"]);
  });

  it("leads with every featured item, in order", () => {
    const cards = layoutPortfolio(items(2, 3));
    expect(cards.map((c) => c.item.id)).toEqual(["f0", "f1", "f2", "p0", "p1"]);
    expect(cards.slice(0, 3).every((c) => c.variant === "feature" && c.colSpan === 12)).toBe(true);
    expect(cards[3]!.indexLabel).toBe("04 / 05");
  });
});
