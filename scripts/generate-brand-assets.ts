// Regenerates every icon and social image:  npx tsx scripts/generate-brand-assets.ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { BASE } from "../components/brand/mark";
import { appIcon, masterIcon, pixelIcon, tabIcon } from "./brand/icons";
import { socialCard } from "./brand/social-card";

const root = path.resolve(__dirname, "..");

const png = (svg: string) => sharp(Buffer.from(svg)).ensureAlpha().png({ compressionLevel: 9 }).toBuffer();
const opaquePng = (svg: string) =>
  sharp(Buffer.from(svg)).flatten({ background: BASE }).png({ compressionLevel: 9 }).toBuffer();

/** An ICO is a small directory followed by the images; PNG payloads are valid in every browser. */
function ico(images: { size: number; data: Buffer }[]) {
  const header = Buffer.alloc(6 + images.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + i * 16;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

async function write(file: string, data: Buffer | string) {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
  console.log(`${file}  ${Buffer.byteLength(data)} bytes`);
}

async function main() {
  await write("app/icon.svg", masterIcon() + "\n");
  await write(
    "app/favicon.ico",
    ico([
      { size: 16, data: await png(pixelIcon()) },
      { size: 32, data: await png(tabIcon(32)) },
      { size: 48, data: await png(tabIcon(48)) },
    ]),
  );
  await write("app/apple-icon.png", await opaquePng(appIcon({ px: 180, width: 0.7, rounded: false })));
  await write("public/icons/icon-192.png", await png(appIcon({ px: 192, width: 0.7, rounded: true })));
  await write("public/icons/icon-512.png", await png(appIcon({ px: 512, width: 0.7, rounded: true })));
  // 0.62 wide keeps the mark's corners inside the maskable safe circle (80% diameter).
  await write("public/icons/icon-maskable-512.png", await opaquePng(appIcon({ px: 512, width: 0.62, rounded: false })));

  const card = await socialCard(root);
  const alt = "Kareem Anis, video editor, colorist and motion designer, beside his name on a dark background.\n";
  for (const name of ["opengraph-image", "twitter-image"]) {
    await write(`app/${name}.jpg`, card);
    await write(`app/${name}.alt.txt`, alt.trim());
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
