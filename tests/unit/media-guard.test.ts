import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/content/defaults";
import { repairSetting } from "@/lib/content/settings-repair";
import { settingsSchemas } from "@/lib/content/schemas";
import { coversMedia, guardsTarget } from "@/lib/media-guard";

// An element reduced to what the guard asks of it: which selectors it or an ancestor matches.
const element = (matches: string[], textContent = "") => ({
  textContent,
  closest: (selector: string) =>
    selector.split(/,\s*/).some((part) => matches.includes(part)) ? ({} as Element) : null,
});

describe("media guard targets", () => {
  it("guards pictures, videos and marked elements on public pages, links included", () => {
    for (const tag of ["img", "video", "picture", "canvas", "[data-guard]"]) {
      expect(guardsTarget(element([tag]), "/")).toBe(true);
    }
    expect(guardsTarget(element(["img", "a[href]"]), "/downloads/tool")).toBe(true);
  });

  it("leaves text, links and form fields alone", () => {
    expect(guardsTarget(element(["p"], "words"), "/")).toBe(false);
    expect(guardsTarget(element(["a[href]"], "mail"), "/")).toBe(false);
    expect(guardsTarget(element(["input"]), "/")).toBe(false);
    expect(guardsTarget(element(["textarea", "[data-guard]"]), "/")).toBe(false);
  });

  it("does nothing under /admin", () => {
    expect(guardsTarget(element(["img"]), "/admin")).toBe(false);
    expect(guardsTarget(element(["video"]), "/admin/content")).toBe(false);
    expect(coversMedia(element([]), [element(["img"])], "/admin")).toBe(false);
  });

  it("guards a bare layer over a picture, but not text or a link over one", () => {
    const below = [element([]), element(["img"])];
    expect(coversMedia(element([]), below, "/")).toBe(true);
    expect(coversMedia(element([], "Title"), below, "/")).toBe(false);
    expect(coversMedia(element(["a[href]"]), below, "/")).toBe(false);
    expect(coversMedia(element([]), [element([])], "/")).toBe(false);
  });
});

describe("mediaGuard setting", () => {
  it("is on by default, and a stored choice survives repair", () => {
    expect(DEFAULT_SETTINGS.mediaGuard).toEqual({ enabled: true });
    expect(repairSetting("mediaGuard", { enabled: false })).toEqual({ enabled: false });
    expect(repairSetting("mediaGuard", {})).toEqual({ enabled: true });
    expect(repairSetting("mediaGuard", { enabled: "no" })).toEqual({ enabled: true });
    expect(settingsSchemas.mediaGuard.safeParse({ enabled: "no" }).success).toBe(false);
  });
});
