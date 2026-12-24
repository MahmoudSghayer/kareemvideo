// The Hero tab's own rules, apart from the screen so they can be tested.
import type { AssetDTO } from "@/lib/storage/assets";
import type { HeroPictureStyle, HeroSettingsDTO, HeroVisual, PublicHeroPicture } from "@/lib/content/types";

export interface HeroForm {
  visual: HeroVisual;
  style: HeroPictureStyle;
  /** Null is the built-in picture. */
  asset: AssetDTO | null;
}

export const heroForm = ({ visual, style, asset }: HeroSettingsDTO): HeroForm => ({ visual, style, asset });

/** The look is of the owner's own picture: the built-in one is always a cut-out. */
export const heroLook = ({ style, asset }: HeroForm): HeroPictureStyle => (asset ? style : "cutout");

/** The form's picture as the site's component takes it; null is the built-in one. */
export function heroPicture(form: HeroForm): PublicHeroPicture | null {
  const { url, width, height } = form.asset ?? {};
  return url && width && height ? { url, width, height, style: heroLook(form) } : null;
}

/** What the form would leave in the slot. */
export const heroChoice = (form: HeroForm) => ({ visual: form.visual, style: heroLook(form), assetId: form.asset?.id ?? null });

/**
 * The body of the PUT, which states the whole slot. `baseUpdatedAt` names the saved state the form
 * started from, so that a stale form cannot undo another save.
 */
export const heroBody = (form: HeroForm, baseUpdatedAt: string | null) => ({ ...heroChoice(form), baseUpdatedAt });

/** A newly chosen file sets the look that suits it; an unreadable one (null) leaves it. */
export const lookFor = (transparent: boolean | null, current: HeroPictureStyle): HeroPictureStyle =>
  transparent === null ? current : transparent ? "cutout" : "framed";

/**
 * True when the picture is known to have no see-through parts. `reading` is what was read from the
 * file when it was chosen; after a reload only a JPEG can still be told.
 */
export const isOpaque = (asset: AssetDTO, reading: boolean | null | undefined): boolean =>
  /^jpe?g$/i.test(asset.ext) || reading === false;
