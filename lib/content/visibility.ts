import type { ContentStatus, PublicState } from "./types";

/**
 * The one rule for what the public site may show (portfolio items and downloads alike).
 * `category` is null when the item is uncategorised.
 */
export function publicState(
  status: ContentStatus,
  category: { isVisible: boolean } | null,
): Exclude<PublicState, "no_files"> {
  if (status !== "published") return "draft";
  return category === null || category.isVisible ? "live" : "hidden_category";
}

export function isPubliclyVisible(
  status: ContentStatus,
  category: { isVisible: boolean } | null,
): boolean {
  return publicState(status, category) === "live";
}

/** A download also needs a version with a ready file. */
export function downloadPublicState(
  status: ContentStatus,
  category: { isVisible: boolean } | null,
  hasReadyFile: boolean,
): PublicState {
  const state = publicState(status, category);
  return state === "live" && !hasReadyFile ? "no_files" : state;
}
