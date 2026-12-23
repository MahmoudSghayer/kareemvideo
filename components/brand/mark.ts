// Anton "K" and "A" outlines (font units, y up, cap height 1760), SIL Open Font License 1.1.
export const K_PATH = "M78 0V1760H426V1055L590 1760H944L747 954L985 0H620L428 852V0Z";
export const A_PATH = "M30 0 200 1760H797L964 0H631L606 284H394L372 0ZM419 565H579L502 1460H486Z";

export const INK = "#F2EFE8";
export const ORANGE = "#FF6A2C";
export const BASE = "#08090C";

export const CAP_HEIGHT = 1760;
/** Horizontal offsets that put K's ink at x=0 and leave a tight gap before A. */
export const K_X = -78;
export const A_X = 997;
export const DOT = { cx: 2391, cy: CAP_HEIGHT / 2, r: 260 };
export const MARK_WIDTH = DOT.cx + DOT.r;
