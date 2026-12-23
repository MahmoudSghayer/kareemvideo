import { describe, expect, it } from "vitest";
import { linkify, parseDescription } from "@/components/downloads/description";
import { dottedType, formatBytes, formatDate, versionLabel } from "@/components/downloads/format";

const links = (text: string) => linkify(text).flatMap((s) => (s.type === "link" ? [s.href] : []));

describe("parseDescription", () => {
  it("reads paragraphs, sub-headings and lists", () => {
    const blocks = parseDescription("One\ntwo\r\n\r\n## Inside\n- a\n- b\nafter");
    expect(blocks).toEqual([
      { type: "paragraph", spans: [{ type: "text", text: "One two" }] },
      { type: "heading", spans: [{ type: "text", text: "Inside" }] },
      { type: "list", items: [[{ type: "text", text: "a" }], [{ type: "text", text: "b" }]] },
      { type: "paragraph", spans: [{ type: "text", text: "after" }] },
    ]);
  });

  it("returns nothing for blank input", () => {
    expect(parseDescription(" \n\n ")).toEqual([]);
  });

  it("keeps markup as literal text", () => {
    const source = '<script>alert(1)</script> <img src=x onerror="alert(2)">';
    expect(parseDescription(source)).toEqual([
      { type: "paragraph", spans: [{ type: "text", text: source }] },
    ]);
  });

  it("links only https addresses", () => {
    expect(
      links("javascript:alert(1) data:text/html,x http://plain.example JAVASCRIPT://a //x.example"),
    ).toEqual([]);
    expect(links("see https://example.com/a?b=1, or (https://example.com/c).")).toEqual([
      "https://example.com/a?b=1",
      "https://example.com/c",
    ]);
    expect(links("https://en.wikipedia.org/wiki/Cut_(film)")).toEqual([
      "https://en.wikipedia.org/wiki/Cut_(film)",
    ]);
    expect(links('https://a.example/"onmouseover="x')).toEqual(["https://a.example/"]);
    expect(links("https:// https://...")).toEqual([]);
  });

  it("handles very long lines quickly and without losing text", () => {
    const hostile = [
      "a".repeat(200_000),
      `https://example.com/${")".repeat(100_000)}`,
      `https://example.com/${".".repeat(100_000)}x`,
      "https://".repeat(20_000),
    ];
    const started = Date.now();
    for (const line of hostile) {
      const rebuilt = linkify(line)
        .map((s) => (s.type === "link" ? s.href : s.text))
        .join("");
      expect(rebuilt).toBe(line);
    }
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe("formatting", () => {
  it("prints sizes with one decimal", () => {
    expect(formatBytes(1)).toBe("0.1 KB");
    expect(formatBytes(86 * 1024)).toBe("86.0 KB");
    expect(formatBytes(50_541_363)).toBe("48.2 MB");
    expect(formatBytes(1024 ** 2 - 1)).toBe("1.0 MB");
    expect(formatBytes(3 * 1024 ** 3)).toBe("3.0 GB");
  });

  it("prints the UTC day, versions and types", () => {
    expect(formatDate("2026-09-12T23:30:00.000Z", "en")).toBe("12 Sep 2026");
    expect(versionLabel("1.2")).toBe("v1.2");
    expect(versionLabel("V2")).toBe("v2");
    expect(dottedType("ZIP")).toBe(".ZIP");
    expect(dottedType("EXE/DMG")).toBe("EXE/DMG");
  });
});
