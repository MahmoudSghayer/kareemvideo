/** Reads just enough of a PNG or WebP to tell whether it is animated. */
export function isAnimatedImage(bytes: Uint8Array, type: string): boolean {
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (type === "image/webp") {
    // The animation bit lives in the extended header, which is always the first chunk.
    return tag(0) === "RIFF" && tag(8) === "WEBP" && tag(12) === "VP8X" && (bytes[20]! & 0x02) !== 0;
  }
  if (type !== "image/png") return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // Chunks: length, type, data, checksum. APNG announces itself before the first image data.
  for (let at = 8; at + 8 <= bytes.length; at += 12 + view.getUint32(at)) {
    if (tag(at + 4) === "acTL") return true;
    if (tag(at + 4) === "IDAT") return false;
  }
  return false;
}

export function hasAlpha(rgba: Uint8ClampedArray | Uint8Array): boolean {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i]! < 255) return true;
  return false;
}
