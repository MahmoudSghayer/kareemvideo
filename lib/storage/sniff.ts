export const SNIFF_BYTES = 32;

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.subarray(start, end));

const startsWith = (bytes: Uint8Array, signature: number[]) =>
  signature.every((byte, i) => bytes[i] === byte);

/** The box type / brand fields of ISO base media files (MP4, MOV, AVIF). */
const boxType = (bytes: Uint8Array) => ascii(bytes, 4, 8);
const majorBrand = (bytes: Uint8Array) => ascii(bytes, 8, 12);

const isJpeg = (b: Uint8Array) => startsWith(b, [0xff, 0xd8, 0xff]);
const isMp4 = (b: Uint8Array) => boxType(b) === "ftyp";

const SIGNATURES: Record<string, (bytes: Uint8Array) => boolean> = {
  jpg: isJpeg,
  jpeg: isJpeg,
  png: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  gif: (b) => ["GIF87a", "GIF89a"].includes(ascii(b, 0, 6)),
  webp: (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP",
  avif: (b) => boxType(b) === "ftyp" && ["avif", "avis", "mif1", "msf1"].includes(majorBrand(b)),
  mp4: isMp4,
  m4v: isMp4,
  // Older QuickTime files have no `ftyp` and open straight into another atom.
  mov: (b) => ["ftyp", "moov", "mdat", "wide", "free"].includes(boxType(b)),
  webm: (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]),
};

/** Whether the first bytes of a public image or video match its stored extension. */
export function matchesSignature(ext: string, bytes: Uint8Array): boolean {
  return Object.prototype.hasOwnProperty.call(SIGNATURES, ext) && SIGNATURES[ext]!(bytes);
}
