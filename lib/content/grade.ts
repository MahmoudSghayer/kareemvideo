// The before/after section's rules, shared by the site, the services and the dashboard.

/** The `site_media` slot of each picture. */
export const GRADE_SLOTS = { before: "grade-before", after: "grade-after" } as const;

/** The frame's shape for the built-in pair. */
export const BUILT_IN_RATIO = 16 / 10;
export const MIN_RATIO = 4 / 3;
export const MAX_RATIO = 21 / 9;

interface Size {
  width: number;
  height: number;
}

/** True when the frame can take the picture's own shape. */
export const fitsFrame = ({ width, height }: Size): boolean => {
  const ratio = width / height;
  // A whisker of slack: 2560 × 1097 is a 21:9 picture.
  return ratio >= MIN_RATIO - 0.005 && ratio <= MAX_RATIO + 0.005;
};

/** The frame takes the After picture's shape when it is within limits. */
export const frameRatio = (after: Size): number => (fitsFrame(after) ? after.width / after.height : BUILT_IN_RATIO);

/** More than about 2% apart, so that one of the two will be visibly cropped to line up. */
export const ratiosDiffer = (a: Size, b: Size): boolean =>
  Math.abs((a.width * b.height) / (a.height * b.width) - 1) > 0.02;
