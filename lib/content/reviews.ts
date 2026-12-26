// The review rules that need no database.
import type { ReviewStatus } from "./types";

/** Stars alone have nothing to moderate; any words wait unless the owner approves automatically. */
export function reviewStatus(
  { comment, authorName }: { comment: string | null; authorName: string | null },
  autoApprove: boolean,
): ReviewStatus {
  return autoApprove || (!comment && !authorName) ? "approved" : "pending";
}

export const oneDecimal = (value: number) => Math.round(value * 10) / 10;
