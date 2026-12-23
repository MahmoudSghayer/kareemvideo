import { describe, expect, it } from "vitest";
import {
  DEFAULT_CLIENTS,
  DEFAULT_DOWNLOAD_CATEGORIES,
  DEFAULT_PORTFOLIO_CATEGORIES,
  DEFAULT_PORTFOLIO_ITEMS,
  DEFAULT_SERVICES,
  DEFAULT_SETTINGS,
} from "@/lib/content/defaults";
import { isPaletteKey, PALETTE_KEYS, PALETTES } from "@/lib/content/palettes";
import { projects } from "@/lib/projects";

describe("default content", () => {
  it("has the 8 projects in order with valid palettes and categories", () => {
    expect(DEFAULT_PORTFOLIO_ITEMS.map((i) => i.slug)).toEqual(projects.map((p) => p.id));
    expect(DEFAULT_PORTFOLIO_ITEMS).toHaveLength(8);
    const slugs = DEFAULT_PORTFOLIO_CATEGORIES.map((c) => c.slug);
    for (const item of DEFAULT_PORTFOLIO_ITEMS) {
      expect(isPaletteKey(item.palette)).toBe(true);
      expect(slugs).toContain(item.categorySlug);
    }
  });

  it("keeps each card's colours", () => {
    expect(PALETTE_KEYS).toHaveLength(8);
    DEFAULT_PORTFOLIO_ITEMS.forEach((item, i) => {
      const { bg, grade, metaColor } = projects[i]!;
      expect(PALETTES[item.palette]).toMatchObject({ bg, grade, accent: metaColor });
    });
    expect(isPaletteKey("toString")).toBe(false);
  });

  it("reproduces today's chips", () => {
    DEFAULT_PORTFOLIO_ITEMS.forEach((item, i) => {
      const project = projects[i]!;
      if (project.featuredChips) expect(item.tags).toEqual(project.featuredChips);
      else if (project.chipBadge) expect(item.badge).toBe(project.chip);
      else expect(item.tags.join(" · ")).toBe(project.chip);
    });
    expect(DEFAULT_PORTFOLIO_ITEMS.filter((i) => i.isFeatured).map((i) => i.slug)).toEqual([
      "bmw",
    ]);
    expect(DEFAULT_PORTFOLIO_ITEMS.filter((i) => i.badge).map((i) => i.slug)).toEqual(["damsel"]);
  });

  it("carries services, clients, categories and settings", () => {
    expect(DEFAULT_SERVICES).toHaveLength(6);
    expect(DEFAULT_SERVICES.every((s) => s.title && s.description && s.titleAr)).toBe(true);
    expect(DEFAULT_DOWNLOAD_CATEGORIES).toHaveLength(6);
    expect(DEFAULT_CLIENTS).toHaveLength(10);
    expect(DEFAULT_CLIENTS.at(-1)).toMatchObject({
      logoPath: "/assets/logos/symbol.png",
      showInWall: false,
      showInMarquee: true,
    });
    expect(DEFAULT_SETTINGS.skills.meters.map((m) => m.tone)).toEqual([
      "orange",
      "orange",
      "teal",
      "teal",
    ]);
  });
});
