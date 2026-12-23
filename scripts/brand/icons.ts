import { A_PATH, A_X, BASE, CAP_HEIGHT, DOT, INK, K_PATH, K_X, MARK_WIDTH, ORANGE } from "../../components/brand/mark";

const svg = (view: number, px: number, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${view} ${view}">${body}</svg>`;

/* ---------- 16 px: hand-fitted to the pixel grid ---------- */

// "#" is a solid pixel, "+" a half-tone that smooths a diagonal.
const PIXEL_K = ["##..##", "##.##+", "####+.", "###+..", "####..", "##+##.", "##.+##", "##..##"];
const PIXEL_A = ["..###..", ".+###+.", ".##.##.", ".##.##.", "+#+.+#+", "#######", "##...##", "##...##"];
const PIXEL_DOT = ["+##+", "####", "####", "+##+"];

function pixels(map: string[], x: number, y: number, fill: string) {
  let solid = "";
  let half = "";
  map.forEach((row, j) =>
    [...row].forEach((c, i) => {
      const cell = `M${x + i} ${y + j}h1v1h-1z`;
      if (c === "#") solid += cell;
      else if (c === "+") half += cell;
    }),
  );
  return `<path fill="${fill}" d="${solid}"/>` + (half && `<path fill="${fill}" fill-opacity=".5" d="${half}"/>`);
}

const pixelArt = pixels(PIXEL_K, 1, 6, INK) + pixels(PIXEL_A, 8, 6, INK) + pixels(PIXEL_DOT, 11, 1, ORANGE);

export const pixelIcon = () => svg(16, 16, `<rect width="16" height="16" rx="3.5" fill="${BASE}"/>${pixelArt}`);

/* ---------- Tab sizes: letters as large as the square allows ---------- */

// Slightly condensed and set on 1/16 boundaries so the edges stay sharp at 32 px.
const TAB = { x: 32, baseline: 416, cap: 320, squeeze: 0.9, gap: 24, dotGap: 24, dot: 100 };

function tabMark() {
  const s = TAB.cap / CAP_HEIGHT;
  const sx = s * TAB.squeeze;
  const kWidth = 907 * sx;
  const aWidth = 934 * sx;
  const glyph = (d: string, inkLeft: number, x: number) =>
    `<path fill="${INK}" transform="translate(${(x - inkLeft * sx).toFixed(2)} ${TAB.baseline}) scale(${sx.toFixed(5)} ${(-s).toFixed(5)})" d="${d}"/>`;
  const aLeft = TAB.x + kWidth + TAB.gap;
  const cx = aLeft + aWidth + TAB.dotGap + TAB.dot / 2;
  return (
    glyph(K_PATH, 78, TAB.x) +
    glyph(A_PATH, 30, aLeft) +
    `<circle fill="${ORANGE}" cx="${cx.toFixed(2)}" cy="${TAB.baseline - TAB.cap / 2}" r="${TAB.dot / 2}"/>`
  );
}

const tile = `<rect width="512" height="512" rx="112" fill="${BASE}"/>`;

export const tabIcon = (px: number) => svg(512, px, tile + tabMark());

/**
 * The vector master. Browsers that support SVG favicons pick it over the .ico, so it carries the
 * pixel-fitted drawing for a 16 px viewport as well.
 */
export const masterIcon = () =>
  svg(
    512,
    512,
    `<style>.s{display:none}@media (max-width:20px){.l{display:none}.s{display:inline}}</style>` +
      tile +
      `<g class="l">${tabMark()}</g>` +
      `<g class="s" transform="scale(32)">${pixelArt}</g>`,
  );

/* ---------- App icons: the nav mark with air around it, lit ---------- */

interface AppIcon {
  px: number;
  /** Mark width as a fraction of the canvas. */
  width: number;
  rounded: boolean;
}

export function appIcon({ px, width, rounded }: AppIcon) {
  const s = (512 * width) / MARK_WIDTH;
  const x = (512 - MARK_WIDTH * s) / 2;
  const baseline = (512 + CAP_HEIGHT * s) / 2;
  const radius = rounded ? 112 : 0;
  const dotX = x + DOT.cx * s;
  const dotY = baseline - DOT.cy * s;

  return svg(
    512,
    px,
    `<defs>
      <radialGradient id="warm" gradientUnits="userSpaceOnUse" cx="430" cy="90" r="390">
        <stop offset="0" stop-color="${ORANGE}" stop-opacity=".34"/><stop offset=".55" stop-color="${ORANGE}" stop-opacity=".09"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="cool" gradientUnits="userSpaceOnUse" cx="60" cy="470" r="400">
        <stop offset="0" stop-color="#33CFD6" stop-opacity=".30"/><stop offset=".55" stop-color="#33CFD6" stop-opacity=".08"/><stop offset="1" stop-color="#33CFD6" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="halo">
        <stop offset="0" stop-color="${ORANGE}" stop-opacity=".75"/><stop offset=".45" stop-color="${ORANGE}" stop-opacity=".22"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="edge" x1="1" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#FFB07A" stop-opacity=".65"/><stop offset=".5" stop-color="#FFFFFF" stop-opacity=".07"/><stop offset="1" stop-color="#33CFD6" stop-opacity=".55"/>
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="${radius}" fill="${BASE}"/>
    <rect width="512" height="512" rx="${radius}" fill="url(#warm)"/>
    <rect width="512" height="512" rx="${radius}" fill="url(#cool)"/>
    ${rounded ? `<rect x="3" y="3" width="506" height="506" rx="109" fill="none" stroke="url(#edge)" stroke-width="5"/>` : ""}
    <circle cx="${dotX}" cy="${dotY}" r="${DOT.r * s * 3}" fill="url(#halo)"/>
    <g fill="${INK}" transform="translate(${x} ${baseline}) scale(${s} ${-s})">
      <path transform="translate(${K_X} 0)" d="${K_PATH}"/>
      <path transform="translate(${A_X} 0)" d="${A_PATH}"/>
    </g>
    <circle cx="${dotX}" cy="${dotY}" r="${DOT.r * s}" fill="${ORANGE}"/>`,
  );
}
