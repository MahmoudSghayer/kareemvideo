import { describe, expect, it } from "vitest";
import { cleanOverrides, fromSceneForm, overrideCount, toSceneForm, withLayout } from "@/components/admin/settings/model";
import { DEFAULT_SETTINGS } from "@/lib/content/defaults";
import { settingsSchemas } from "@/lib/content/schemas";

describe("experience scenes", () => {
  const scenes = DEFAULT_SETTINGS.experience.scenes;

  it("round-trips the shipped scenes unchanged", () => {
    expect(scenes.map((s) => fromSceneForm(toSceneForm(s)))).toEqual(scenes);
  });

  it("drops a cleared Arabic period, so the scene does not read as changed", () => {
    const bare = fromSceneForm(toSceneForm({ ...scenes[1]!, periodAr: "  " }));
    expect(bare).not.toHaveProperty("periodAr");
    expect(fromSceneForm(toSceneForm(scenes[0]!)).periodAr).toBe(scenes[0]!.periodAr);
  });

  it("joins the entries when a scene becomes a paragraph, and stays valid", () => {
    const scene = fromSceneForm(withLayout(toSceneForm(scenes[0]!), "paragraph"));
    expect(scene.body).toHaveLength(1);
    expect(scene.body[0]!.en).toContain(scenes[0]!.body[1]!.en);
    expect(settingsSchemas.experience.safeParse({ scenes: [scene] }).success).toBe(true);
  });
});

describe("text overrides", () => {
  it("ignores blanks the way the server does", () => {
    const overrides = { hero_avail: { en: "  ", ar: "" }, work_all: { en: "All work", ar: "" } };
    expect(cleanOverrides(overrides)).toEqual({ work_all: { en: "All work" } });
    expect(overrideCount(overrides, ["hero_avail", "work_all"])).toBe(1);
    expect(cleanOverrides(overrides)).toEqual(settingsSchemas.textOverrides.parse(overrides));
  });
});
