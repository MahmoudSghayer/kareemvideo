// Pure helpers of the settings screen (unit-tested).
import type { ExperienceScene, Localized, SiteSettings } from "@/lib/content/types";

/** Editable lists need a stable key for dragging; it never leaves the browser. */
export type Keyed<T> = T & { id: string };

let counter = 0;
export const newId = () => `row-${Date.now().toString(36)}-${++counter}`;

export const keyed = <T extends object>(list: T[], prefix: string): Keyed<T>[] => list.map((item, i) => ({ ...item, id: `${prefix}-${i}` }));

export function unkeyed<T extends { id: string }>(list: T[]): Omit<T, "id">[] {
  return list.map(({ id: _id, ...rest }) => rest);
}

export const reorderBy = <T extends { id: string }>(list: T[], ids: string[]): T[] => ids.map((id) => list.find((item) => item.id === id)!);

export interface SceneForm extends Omit<ExperienceScene, "subtitle" | "body"> {
  subtitle: Localized;
  body: Keyed<Localized>[];
}

export const toSceneForm = (scene: ExperienceScene): SceneForm => ({
  ...scene,
  subtitle: scene.subtitle ?? { en: "", ar: "" },
  body: keyed(scene.body, scene.id),
});

export function fromSceneForm(scene: SceneForm): ExperienceScene {
  const subtitle = scene.subtitle.en.trim() || scene.subtitle.ar.trim() ? scene.subtitle : null;
  const { periodAr, ...rest } = scene;
  // A cleared Arabic period is no Arabic period, or an untouched scene would read as changed.
  return { ...rest, ...(periodAr?.trim() ? { periodAr } : {}), subtitle, body: unkeyed(scene.body) };
}

/** A paragraph has exactly one entry, so the others are joined into it rather than lost. */
export function withLayout(scene: SceneForm, layout: ExperienceScene["layout"]): SceneForm {
  if (layout !== "paragraph" || scene.body.length === 1) return { ...scene, layout };
  const join = (key: keyof Localized) =>
    scene.body
      .map((entry) => entry[key].trim())
      .filter(Boolean)
      .join(" ");
  return { ...scene, layout, body: [{ id: scene.body[0]?.id ?? newId(), en: join("en"), ar: join("ar") }] };
}

export type Overrides = SiteSettings["textOverrides"];

/** Drops blank values the same way the server does, so "unsaved" means a real difference. */
export function cleanOverrides(overrides: Overrides): Overrides {
  const kept: Overrides = {};
  for (const key of Object.keys(overrides).sort()) {
    const { en, ar } = overrides[key]!;
    const entry = { ...(en?.trim() ? { en } : {}), ...(ar?.trim() ? { ar } : {}) };
    if (Object.keys(entry).length) kept[key] = entry;
  }
  return kept;
}

export const overrideCount = (overrides: Overrides, keys: string[]) => {
  const clean = cleanOverrides(overrides);
  return keys.filter((key) => clean[key]).length;
};
