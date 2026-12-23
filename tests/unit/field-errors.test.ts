import { describe, expect, it } from "vitest";
import { z } from "zod";
import { fieldErrors } from "@/lib/http/field-errors";

function messageFor(schema: z.ZodType, value: unknown): string | undefined {
  const result = schema.safeParse(value);
  return result.success ? undefined : fieldErrors(result.error)._?.[0];
}

describe("field errors for limits", () => {
  it.each([
    [z.string().max(254), "a".repeat(255), "Keep this to 254 characters or fewer."],
    [z.string().min(8), "abc", "Use at least 8 characters."],
    [z.string().min(1), "", "Use at least 1 character."],
    [z.array(z.number()).max(2), [1, 2, 3], "Keep this to 2 items or fewer."],
    [z.array(z.number()).min(1), [], "Add at least 1 item."],
    [z.number().max(100), 101, "Enter 100 or less."],
    [z.int().min(16), 15, "Enter 16 or more."],
    [z.number().positive(), 0, "Enter a number above 0."],
    [z.number().lt(10), 10, "Enter a number below 10."],
  ])("says what to do (%#)", (schema, value, message) => {
    expect(messageFor(schema, value)).toBe(message);
  });

  it("leaves a message the schema chose", () => {
    expect(messageFor(z.string().min(1, "Required"), "")).toBe("Required");
    expect(messageFor(z.array(z.number()).max(1, "At most 1 tag"), [1, 2])).toBe("At most 1 tag");
  });

  it("keys messages by path", () => {
    const result = z.object({ a: z.object({ b: z.string().max(1) }) }).safeParse({ a: { b: "xx" } });
    expect(result.success ? null : fieldErrors(result.error)).toEqual({
      "a.b": ["Keep this to 1 character or fewer."],
    });
  });
});
