import { describe, expect, it } from "vitest";
import { heroBody, heroChoice, heroForm, heroPicture, heroWarnings, isOpaque, isTiny, lookFor } from "@/components/admin/settings/hero-model";
import type { AssetDTO } from "@/lib/storage/assets";

const asset = (ext: string) => ({ id: "a1", ext }) as AssetDTO;

describe("the hero tab", () => {
  it("sends the whole slot, with the asset by id", () => {
    const form = heroForm({ visual: "picture", style: "framed", asset: asset("jpg"), updatedAt: "2026-01-01T00:00:00Z" });
    expect(heroBody(form, "2026-01-01T00:00:00Z")).toEqual({ visual: "picture", style: "framed", assetId: "a1", baseUpdatedAt: "2026-01-01T00:00:00Z" });
    expect(heroBody({ ...form, asset: null, visual: "rings" }, null)).toEqual({ visual: "rings", style: "cutout", assetId: null, baseUpdatedAt: null });
    // With no picture of his own there is no look to choose: the built-in one is a cut-out.
    expect(heroChoice({ ...form, asset: null }).style).toBe("cutout");
    expect(heroChoice(form)).toEqual({ visual: "picture", style: "framed", assetId: "a1" });
  });

  it("hands the site's component his own picture, or null for the built-in one", () => {
    const own = { id: "a1", ext: "jpg", url: "https://files/p.jpg", width: 900, height: 1200 } as AssetDTO;
    expect(heroPicture({ visual: "picture", style: "framed", asset: own })).toEqual({ url: own.url, width: 900, height: 1200, style: "framed" });
    expect(heroPicture({ visual: "picture", style: "framed", asset: null })).toBeNull();
  });

  it("preselects the look from the file's transparency, and keeps it for a file it cannot read", () => {
    expect(lookFor(true, "framed")).toBe("cutout");
    expect(lookFor(false, "cutout")).toBe("framed");
    expect(lookFor(null, "framed")).toBe("framed");
  });

  it("knows a picture without transparency by the reading, and a JPEG without one", () => {
    expect(isOpaque(asset("jpg"), undefined)).toBe(true);
    expect(isOpaque(asset("png"), false)).toBe(true);
    expect(isOpaque(asset("png"), true)).toBe(false);
    expect(isOpaque(asset("webp"), undefined)).toBe(false);
  });

  it("refuses only a picture under 200 px on its longer side", () => {
    expect(isTiny({ width: 1, height: 1 })).toBe(true);
    expect(isTiny({ width: 199, height: 120 })).toBe(true);
    expect(isTiny({ width: 120, height: 200 })).toBe(false);
  });

  it("warns of a small, a wide and an opaque picture, each on its own or together", () => {
    const warnings = (width: number, height: number, ext = "png", style: "cutout" | "framed" = "cutout") =>
      heroWarnings({ visual: "picture", style, asset: { id: "a1", ext, width, height } as AssetDTO }, undefined).map((text) => text.match(/small,|wide|solid/)?.[0]);
    expect(warnings(1280, 1600)).toEqual([]);
    expect(warnings(640, 799)).toEqual(["small,"]);
    expect(warnings(640, 800)).toEqual([]);
    expect(warnings(1000, 800)).toEqual([]); // wider by exactly a quarter
    expect(warnings(3000, 600)).toEqual(["wide"]);
    expect(warnings(600, 400, "jpg")).toEqual(["solid", "small,", "wide"]);
    expect(warnings(600, 400, "jpg", "framed")).toEqual(["small,", "wide"]);
    expect(heroWarnings({ visual: "picture", style: "cutout", asset: null }, undefined)).toEqual([]);
  });
});
