// The Two moods tab's own rules, apart from the screen so they can be tested.
import { fitsFrame, ratiosDiffer } from "@/lib/content/grade";
import type { GradeSettingsDTO, PublicGrade, PublicPicture } from "@/lib/content/types";
import type { AssetDTO } from "@/lib/storage/assets";

export interface GradeForm {
  before: AssetDTO | null;
  after: AssetDTO | null;
}

export const gradeForm = ({ before, after }: GradeSettingsDTO): GradeForm => ({ before, after });

/** What the form would leave in the two slots. */
export const gradeChoice = (form: GradeForm) => ({ beforeId: form.before?.id ?? null, afterId: form.after?.id ?? null });

const picture = (asset: AssetDTO | null): PublicPicture | null => {
  const { url, width, height } = asset ?? {};
  return url && width && height ? { url, width, height } : null;
};

/** What the site's frame would be given: null, the built-in pair, until both are there. */
export function gradePictures(form: GradeForm): PublicGrade | null {
  const before = picture(form.before);
  const after = picture(form.after);
  return before && after ? { before, after } : null;
}

/** Said while the site still shows the built-in pair; null once both pictures are there. */
export function gradeNotice({ before, after }: GradeForm): { title: string; text: string } | null {
  if (before && after) return null;
  if (!before && !after) return { title: "The built-in pair is in use", text: "Upload a Before and an After picture of the same frame to replace it." };
  return {
    title: "The site still shows the built-in pair",
    text: `Add the ${before ? "After" : "Before"} picture too: yours appear only when both are there. You can save this one meanwhile.`,
  };
}

/** What will not look right about the pair, told before saving and never a refusal. */
export function gradeWarnings(form: GradeForm): string[] {
  const pair = gradePictures(form);
  if (!pair) return [];
  return [
    ratiosDiffer(pair.before, pair.after) &&
      "The two pictures are not the same shape, so their edges are cropped differently and they may not line up. Export both at the same size.",
    !fitsFrame(pair.after) && "The After picture is narrower than 9:16 or wider than 21:9, so both are cropped to 16:10.",
  ].filter((text): text is string => Boolean(text));
}
