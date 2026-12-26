import { describe, expect, it } from "vitest";
import { logoStyle } from "@/lib/content/logo-style";

describe("how a client's logo is drawn", () => {
  it("paints an uploaded logo one colour when it matches the others", () => {
    expect(logoStyle("mono", "https://cdn.example.com/a.png", 0.7)).toEqual({
      opacity: 0.7,
      filter: "brightness(0) invert(.91)",
    });
  });

  it("leaves a built-in logo as it was", () => {
    expect(logoStyle("mono", "/assets/logos/wans.png", 0.46)).toEqual({ opacity: 0.46 });
  });

  it("neither filters nor dims original colours", () => {
    expect(logoStyle("original", "https://cdn.example.com/a.png", 0.46)).toEqual({ opacity: 1 });
  });
});
