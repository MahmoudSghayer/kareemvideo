import {
  PIN_MIN_DIGITS_LENGTH,
  PIN_MIN_LENGTH,
  validatePinPolicy,
  type PinPolicyCode,
} from "@/lib/auth/pin-policy";

export type CheckState = "met" | "unmet" | "pending";

const ORDER: PinPolicyCode[] = [
  "too_short",
  "digits_too_short",
  "repeated",
  "sequence",
  "common",
];
const LABELS = [
  `At least ${PIN_MIN_LENGTH} characters`,
  `At least ${PIN_MIN_DIGITS_LENGTH} if it is only numbers`,
  "Not one repeated character",
  "Not a straight run like 123456",
  "Not a common code",
];

/** The real policy stops at its first failure, so rules after it are not judged yet. */
export function policyChecklist(code: string): { label: string; state: CheckState }[] {
  const result = validatePinPolicy(code);
  const failed = result.ok ? ORDER.length : ORDER.indexOf(result.code);
  return LABELS.map((label, i) => ({
    label,
    state: !code || failed < 0 || i > failed ? "pending" : i < failed ? "met" : "unmet",
  }));
}

export interface Strength {
  /** 0..1, for the bar. */
  score: number;
  label: "" | "Too weak" | "Fair" | "Good" | "Strong";
}

/** Advisory only; nothing is ever blocked on it. */
export function codeStrength(code: string): Strength {
  const length = Array.from(code).length;
  if (length === 0) return { score: 0, label: "" };
  const variety = [/\p{Ll}/u, /\p{Lu}/u, /\p{N}/u, /[^\p{L}\p{N}]/u].filter((r) => r.test(code))
    .length;
  const score = Math.min(1, (Math.min(length, 16) / 16) * 0.7 + (variety / 4) * 0.45);
  if (!validatePinPolicy(code).ok) return { score: Math.min(score, 0.2), label: "Too weak" };
  if (length >= 12 && score >= 0.7) return { score, label: "Strong" };
  if (length >= 9 && score >= 0.5) return { score: Math.min(score, 0.7), label: "Good" };
  return { score: Math.min(score, 0.45), label: "Fair" };
}
