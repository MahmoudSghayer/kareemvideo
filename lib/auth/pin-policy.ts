// Pure, so the dashboard can apply the same rules before submitting.

export const PIN_MIN_LENGTH = 8;
/** Digits alone give far fewer guesses per character. */
export const PIN_MIN_DIGITS_LENGTH = 10;
export const PIN_MAX_LENGTH = 128;

export type PinPolicyCode =
  | "too_short"
  | "digits_too_short"
  | "too_long"
  | "repeated"
  | "sequence"
  | "common";

export type PinPolicyResult = { ok: true } | { ok: false; code: PinPolicyCode; message: string };

const COMMON_PINS = new Set([
  "000000", "121212", "123123", "112233", "123321", "696969", "159753", "147258", "789456",
  "741852", "102030", "010203", "123654", "111222", "11223344", "12341234", "1234567890",
  "0987654321", "147258369", "123456789a", "123456a", "a123456", "abc123", "abcd1234",
  "password", "password1", "password123", "passw0rd", "qwerty", "qwerty123", "qwertyuiop",
  "asdfgh", "1q2w3e", "1q2w3e4r", "1qaz2wsx", "zaq12wsx", "iloveyou", "letmein", "welcome",
  "monkey", "dragon", "football", "admin123", "administrator", "kareem", "kareem123",
  "kareemanis",
]);

function isRun(chars: string[], step: 1 | -1): boolean {
  return chars.every(
    (char, i) =>
      i === 0 || (char.codePointAt(0) ?? 0) - (chars[i - 1]?.codePointAt(0) ?? 0) === step,
  );
}

export function validatePinPolicy(pin: string): PinPolicyResult {
  const chars = Array.from(pin.normalize("NFC"));
  const fail = (code: PinPolicyCode, message: string): PinPolicyResult => ({
    ok: false,
    code,
    message,
  });
  if (chars.length < PIN_MIN_LENGTH) {
    return fail("too_short", `Use at least ${PIN_MIN_LENGTH} characters.`);
  }
  if (chars.length < PIN_MIN_DIGITS_LENGTH && chars.every((c) => /\p{Nd}/u.test(c))) {
    return fail(
      "digits_too_short",
      `A code of only numbers needs at least ${PIN_MIN_DIGITS_LENGTH} digits.`,
    );
  }
  if (chars.length > PIN_MAX_LENGTH) {
    return fail("too_long", `Use at most ${PIN_MAX_LENGTH} characters.`);
  }
  if (chars.every((c) => c === chars[0])) {
    return fail("repeated", "Don't repeat a single character.");
  }
  const lower = chars.map((c) => c.toLowerCase());
  if (isRun(lower, 1) || isRun(lower, -1)) {
    return fail("sequence", "Don't use a straight run such as 123456 or abcdef.");
  }
  if (COMMON_PINS.has(lower.join(""))) {
    return fail("common", "That one is too common. Pick something harder to guess.");
  }
  return { ok: true };
}
