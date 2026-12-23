import { describe, expect, it } from "vitest";
import { PURPOSE_RULES, UPLOAD_PURPOSES } from "@/lib/storage/file-rules";
import { matchesSignature } from "@/lib/storage/sniff";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)),
  );
const box = (type: string, brand = "") => bytes([0, 0, 0, 24], type, brand);

const samples: Record<string, Uint8Array> = {
  jpg: bytes([0xff, 0xd8, 0xff, 0xe0]),
  jpeg: bytes([0xff, 0xd8, 0xff, 0xdb]),
  png: bytes([0x89], "PNG\r\n", [0x1a, 0x0a]),
  gif: bytes("GIF89a"),
  webp: bytes("RIFF", [1, 2, 3, 4], "WEBP"),
  avif: box("ftyp", "avif"),
  mp4: box("ftyp", "isom"),
  m4v: box("ftyp", "M4V "),
  mov: box("ftyp", "qt  "),
  webm: bytes([0x1a, 0x45, 0xdf, 0xa3]),
};

describe("matchesSignature", () => {
  it.each(Object.entries(samples))("accepts a %s header", (ext, header) => {
    expect(matchesSignature(ext, header)).toBe(true);
  });

  it.each([
    ["gif", bytes("GIF87a")],
    ["avif", box("ftyp", "avis")],
    ["avif", box("ftyp", "mif1")],
    ["avif", box("ftyp", "msf1")],
    ["mov", box("moov")],
    ["mov", box("mdat")],
    ["mov", box("wide")],
    ["mov", box("free")],
  ])("accepts the %s variant", (ext, header) => {
    expect(matchesSignature(ext, header)).toBe(true);
  });

  it.each([
    ["jpg", bytes("this is a text file")],
    ["png", samples.jpg!],
    ["gif", bytes("GIF90a")],
    ["webp", bytes("RIFF", [1, 2, 3, 4], "WAVE")],
    ["avif", box("ftyp", "isom")],
    ["mp4", box("moov")],
    ["webm", samples.mp4!],
    ["jpg", new Uint8Array()],
    ["mp4", bytes([0, 0])],
    ["svg", bytes("<svg>")],
    ["constructor", samples.jpg!],
  ])("rejects %s content that is something else", (ext, header) => {
    expect(matchesSignature(ext, header)).toBe(false);
  });

  it("has a signature for every extension a public purpose accepts", () => {
    for (const purpose of UPLOAD_PURPOSES) {
      const rule = PURPOSE_RULES[purpose];
      if (rule.bucket !== "public") continue;
      for (const ext of Object.keys(rule.types)) expect(samples[ext], ext).toBeDefined();
    }
  });
});
