import { describe, expect, it } from "vitest";
import { gradeChoice, gradeNotice, gradePictures, gradeWarnings } from "@/components/admin/settings/grade-model";
import { fitsFrame, frameRatio, frameWidth, ratiosDiffer } from "@/lib/content/grade";
import { gradeUpdateSchema } from "@/lib/content/schemas";
import type { AssetDTO } from "@/lib/storage/assets";

const asset = (id: string, width = 1600, height = 900) => ({ id, url: `https://files/${id}.jpg`, width, height }) as AssetDTO;
const size = (width: number, height: number) => ({ width, height });

describe("the two moods tab", () => {
  it("sends both slots by id", () => {
    expect(gradeChoice({ before: asset("a"), after: null })).toEqual({ beforeId: "a", afterId: null });
  });

  it("uses the owner's pictures only when both are there, and says so otherwise", () => {
    expect(gradePictures({ before: asset("a"), after: null })).toBeNull();
    expect(gradePictures({ before: null, after: asset("b") })).toBeNull();
    expect(gradePictures({ before: asset("a"), after: asset("b") })?.after.url).toBe("https://files/b.jpg");
    expect(gradeNotice({ before: null, after: null })?.title).toBe("The built-in pair is in use");
    expect(gradeNotice({ before: asset("a"), after: null })?.title).toBe("The site still shows the built-in pair");
    expect(gradeNotice({ before: asset("a"), after: asset("b") })).toBeNull();
  });

  it("warns when the shapes differ by more than 2%, or cannot be the frame's", () => {
    expect(ratiosDiffer(size(1600, 900), size(1600, 910))).toBe(false);
    expect(ratiosDiffer(size(1600, 900), size(1600, 930))).toBe(true);
    expect(gradeWarnings({ before: asset("a"), after: asset("b") })).toEqual([]);
    expect(gradeWarnings({ before: asset("a", 1600, 1200), after: asset("b") })).toHaveLength(1);
    expect(gradeWarnings({ before: asset("a", 900, 1600), after: asset("b", 900, 1600) })).toEqual([]);
    expect(gradeWarnings({ before: asset("a", 900, 2400), after: asset("b", 900, 2400) })).toHaveLength(1);
  });

  it("gives the frame the After picture's shape within 9:16 and 21:9", () => {
    expect(frameRatio(size(1920, 1080))).toBeCloseTo(16 / 9);
    expect(fitsFrame(size(2560, 1097))).toBe(true);
    expect(frameRatio(size(1080, 1920))).toBeCloseTo(9 / 16);
    expect(frameRatio(size(1440, 2558))).toBeCloseTo(1440 / 2558);
    expect(frameRatio(size(1000, 2400))).toBe(1.6);
    expect(frameRatio(size(3000, 1000))).toBe(1.6);
  });

  it("keeps the frame within the screen's height and the picture's own pixels", () => {
    expect(frameWidth(size(1440, 2558))).toBe("min(100%, calc(84svh * 0.5629), 1440px)");
    expect(frameWidth(size(1920, 1080))).toBe("min(100%, calc(84svh * 1.7778), 1920px)");
  });

  it("validates a save", () => {
    const id = "4b6f3c1e-8a1a-4a0e-9c59-0b1f0a5d9f11";
    expect(gradeUpdateSchema.safeParse({ beforeId: null, afterId: null }).success).toBe(true);
    expect(gradeUpdateSchema.safeParse({ beforeId: id, afterId: id }).success).toBe(false);
    expect(gradeUpdateSchema.safeParse({ beforeId: id }).success).toBe(false);
    expect(gradeUpdateSchema.safeParse({ beforeId: "x", afterId: null }).success).toBe(false);
  });
});
