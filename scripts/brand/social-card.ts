import path from "node:path";
import sharp from "sharp";
import { A_PATH, A_X, BASE, CAP_HEIGHT, DOT, INK, K_PATH, K_X, MARK_WIDTH, ORANGE } from "../../components/brand/mark";
import { anton, mono, type Face } from "./glyphs";

const W = 1200;
const H = 630;
const TEAL = "#33CFD6";
// Text starts here: inside the central 80%, clear of platform cropping and overlays.
const LEFT = 120;

/** Sets a line of outlined text. `cap` is the cap height in px, `tracking` is in px. */
function line(face: Face, text: string, x: number, baseline: number, cap: number, tracking: number, fill: string) {
  const s = cap / face.capHeight;
  let pen = 0;
  let paths = "";
  for (const char of text) {
    const glyph = face.glyphs[char];
    if (!glyph) throw new Error(`No outline for "${char}" in scripts/brand/glyphs.ts`);
    if (glyph.d) paths += `<path transform="translate(${pen.toFixed(1)} 0)" d="${glyph.d}"/>`;
    pen += glyph.w + tracking / s;
  }
  return {
    width: pen * s - tracking,
    svg: `<g fill="${fill}" transform="translate(${x} ${baseline}) scale(${s} ${-s})">${paths}</g>`,
  };
}

const layer = (body: string) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${body}</svg>`);

/** The portrait, cropped to head and torso, graded teal and orange and feathered into the base. */
async function portrait(source: string) {
  const scale = 0.55;
  const face = { x: 660, y: 725 };
  const target = { x: 925, y: 232 };
  const meta = await sharp(source).metadata();
  const width = Math.round(meta.width * scale);
  const left = Math.round(target.x - face.x * scale);
  const top = Math.round(face.y * scale - target.y);
  const cropWidth = Math.min(width, W - left);

  const photo = await sharp(source)
    .resize(width)
    .extract({ left: 0, top, width: cropWidth, height: H })
    .modulate({ saturation: 0.74, brightness: 0.93 })
    .linear(1.08, -10)
    .toBuffer();

  const full = await sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: photo, left, top: 0 }])
    .png()
    .toBuffer();

  const graded = await sharp(full)
    .composite([
      {
        input: layer(`<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="640" y1="630" x2="1200" y2="0">
          <stop offset="0" stop-color="#00A9B8"/><stop offset=".5" stop-color="#4A6C78"/><stop offset="1" stop-color="#FF7A30"/>
        </linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g)"/>`),
        blend: "soft-light",
      },
    ])
    .png()
    .toBuffer();

  // Elliptical falloff keeps him lit and lets the busy street dissolve into the background.
  const mask = layer(`<defs><radialGradient id="m" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1"
      gradientTransform="translate(938 335) scale(330 470)">
      <stop offset="0" stop-color="#fff"/><stop offset=".42" stop-color="#fff"/><stop offset=".68" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient></defs><rect width="${W}" height="${H}" fill="url(#m)"/>`);

  // dest-in after the grade also discards grade colour outside the photo.
  return sharp(graded)
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

export async function socialCard(root: string): Promise<Buffer> {
  const backdrop = layer(`<defs>
      <radialGradient id="o" gradientUnits="userSpaceOnUse" cx="1040" cy="40" r="640">
        <stop offset="0" stop-color="${ORANGE}" stop-opacity=".46"/><stop offset=".5" stop-color="${ORANGE}" stop-opacity=".13"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="t" gradientUnits="userSpaceOnUse" cx="420" cy="720" r="640">
        <stop offset="0" stop-color="${TEAL}" stop-opacity=".30"/><stop offset=".5" stop-color="${TEAL}" stop-opacity=".09"/><stop offset="1" stop-color="${TEAL}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="${BASE}"/>
    <rect width="${W}" height="${H}" fill="url(#o)"/>
    <rect width="${W}" height="${H}" fill="url(#t)"/>`);

  // The nav mark heads the card; its orange dot doubles as the REC light.
  const markCap = 34;
  const m = markCap / CAP_HEIGHT;
  const mark = `<g fill="${INK}" transform="translate(${LEFT} 114) scale(${m} ${-m})">
      <path transform="translate(${K_X} 0)" d="${K_PATH}"/><path transform="translate(${A_X} 0)" d="${A_PATH}"/>
    </g>`;
  const dot = { x: LEFT + DOT.cx * m, y: 114 - DOT.cy * m, r: DOT.r * m };
  const recX = LEFT + MARK_WIDTH * m + 20;
  const rec = line(mono, "REC", recX, 104, 16, 5, INK);
  const timecode = line(mono, "00:00:24:00", recX + rec.width + 22, 104, 16, 3, "#9AA0AA");
  const first = line(anton, "KAREEM", LEFT - 3, 296, 148, 3, INK);
  const second = line(anton, "ANIS", LEFT - 3, 466, 148, 3, "#fff");
  const roleA = line(mono, "VIDEO EDITOR · COLORIST", LEFT, 521, 22, 3, INK);
  const roleB = line(mono, "MOTION DESIGNER", LEFT, 562, 22, 3, INK);

  const type = layer(`<defs>
      <linearGradient id="sig" gradientUnits="userSpaceOnUse" x1="${LEFT}" y1="330" x2="${LEFT + second.width}" y2="440">
        <stop offset="0" stop-color="${ORANGE}"/><stop offset=".42" stop-color="#FFB07A"/><stop offset="1" stop-color="${TEAL}"/>
      </linearGradient>
      <mask id="surname" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">${second.svg}</mask>
      <radialGradient id="halo">
        <stop offset="0" stop-color="${ORANGE}" stop-opacity=".8"/><stop offset=".4" stop-color="${ORANGE}" stop-opacity=".25"/><stop offset="1" stop-color="${ORANGE}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <circle cx="${dot.x}" cy="${dot.y}" r="${dot.r * 3.4}" fill="url(#halo)"/>
    <circle cx="${dot.x}" cy="${dot.y}" r="${dot.r}" fill="${ORANGE}"/>
    ${mark}${rec.svg}${timecode.svg}${first.svg}<rect width="${W}" height="${H}" fill="url(#sig)" mask="url(#surname)"/>${roleA.svg}${roleB.svg}`);

  return sharp(backdrop)
    .composite([{ input: await portrait(path.join(root, "public/assets/kareem.webp")) }, { input: type }])
    .flatten({ background: BASE })
    .jpeg({ quality: 88, mozjpeg: true, chromaSubsampling: "4:4:4" })
    .toBuffer();
}
