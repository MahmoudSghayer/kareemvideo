import { describe, expect, it } from "vitest";
import { inLang, localized } from "@/components/util/inLang";

const marked = (node: unknown) => (node as { props: { lang: string; dir: string; children: unknown } }).props;

describe("text in the other language", () => {
  it("is left alone when it is in the page's language", () => {
    expect(inLang("Three small LUTs.", "en")).toBe("Three small LUTs.");
    expect(inLang("برنامج Premiere Pro للمونتاج السينمائي.", "ar")).toBe("برنامج Premiere Pro للمونتاج السينمائي.");
    expect(inLang("", "ar")).toBe("");
  });

  it("is marked and set its own way when it is not", () => {
    expect(marked(inLang("Three small LUTs.", "ar"))).toMatchObject({ lang: "en", dir: "ltr" });
    expect(marked(inLang("ثلاثة ملفات.", "en"))).toMatchObject({ lang: "ar", dir: "rtl" });
  });

  it("wraps a whole sentence with a link in it once", () => {
    const content = ["See ", "link", " for more."];
    expect(marked(inLang("See  for more.", "ar", content)).children).toBe(content);
    expect(inLang("See  for more.", "en", content)).toBe(content);
  });

  it("uses the Arabic version when there is one, and marks the English one when there is not", () => {
    expect(localized("ar", "Editing", "مونتاج")).toBe("مونتاج");
    expect(localized("en", "Editing", "مونتاج")).toBe("Editing");
    expect(marked(localized("ar", "Editing", ""))).toMatchObject({ lang: "en", dir: "ltr" });
    expect(marked(localized("ar", "Editing", null))).toMatchObject({ lang: "en" });
  });
});
