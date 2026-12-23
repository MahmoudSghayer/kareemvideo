import { describe, expect, it } from "vitest";
import { hashPin, needsRehash, parsePinHash, verifyPin } from "@/lib/auth/pin";
import { validatePinPolicy } from "@/lib/auth/pin-policy";

describe("PIN hashing", () => {
  it("round-trips with the production parameters and a random salt", async () => {
    const [a, b] = await Promise.all([hashPin("open-sesame-42"), hashPin("open-sesame-42")]);
    expect(a).not.toBe(b);
    expect(a.startsWith("scrypt$131072$8$1$")).toBe(true);
    expect(await verifyPin("open-sesame-42", a)).toBe(true);
    expect(await verifyPin("open-sesame-43", a)).toBe(false);
    expect(await verifyPin("", a)).toBe(false);
    expect(needsRehash(a)).toBe(false);
  });

  it("parses the self-describing string", async () => {
    const parsed = parsePinHash(await hashPin("open-sesame-42"));
    expect(parsed).toMatchObject({ N: 131072, r: 8, p: 1 });
    expect(parsed?.salt).toHaveLength(16);
    expect(parsed?.hash).toHaveLength(64);
  });

  it("verifies older parameters and flags them for rehash", async () => {
    const weak = await hashPin("open-sesame-42", { N: 2 ** 14, r: 8, p: 1 });
    expect(await verifyPin("open-sesame-42", weak)).toBe(true);
    expect(needsRehash(weak)).toBe(true);
  });

  it("treats composed and decomposed unicode as the same PIN", async () => {
    const stored = await hashPin("caf\u00e9-1234", { N: 2 ** 14, r: 8, p: 1 });
    expect(await verifyPin("cafe\u0301-1234", stored)).toBe(true);
  });

  it("rejects tampered or malformed strings", async () => {
    const stored = await hashPin("open-sesame-42", { N: 2 ** 14, r: 8, p: 1 });
    const parts = stored.split("$");
    const tampered = (index: number, value: string) =>
      parts.map((p, i) => (i === index ? value : p)).join("$");
    const flipped = Buffer.from(parts[5] as string, "base64");
    flipped[0] = (flipped[0] as number) ^ 1;
    const cases = [
      tampered(5, flipped.toString("base64")),
      tampered(4, Buffer.alloc(16, 7).toString("base64")),
      tampered(1, "8192"),
      tampered(1, "1000000000000"),
      tampered(1, "16385"),
      tampered(2, "-8"),
      tampered(0, "argon2"),
      tampered(5, ""),
      "scrypt$16384$8$1$onlyfive",
      "",
    ];
    for (const value of cases) {
      expect(await verifyPin("open-sesame-42", value), value).toBe(false);
    }
  });
});

describe("PIN policy", () => {
  it.each([
    ["12345", "too_short"],
    ["a!9 zQ4", "too_short"],
    ["582931740", "digits_too_short"],
    ["١٩٨٧٢٤٠٥٣", "digits_too_short"],
    ["x".repeat(129), "too_long"],
    ["0000000000", "repeated"],
    ["aaaaaaaa", "repeated"],
    ["0123456789", "sequence"],
    ["9876543210", "sequence"],
    ["abcdefgh", "sequence"],
    ["HGFEDCBA", "sequence"],
    ["1234567890", "common"],
    ["Password1", "common"],
    ["qwerty123", "common"],
  ])("rejects %s as %s", (pin, code) => {
    expect(validatePinPolicy(pin)).toMatchObject({ ok: false, code });
  });

  it.each(["5829317406", "correct horse battery", "١٩٨٧٢٤٠٥٣١", "a!9 zQ4k", "x".repeat(127) + "y"])(
    "accepts %s",
    (pin) => {
      expect(validatePinPolicy(pin)).toEqual({ ok: true });
    },
  );
});
