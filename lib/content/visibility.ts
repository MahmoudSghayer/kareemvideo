/**
 * The one rule for what the public site may show (portfolio items and downloads alike).
 * `category` is null when the item is uncategorised.
 */
export function isPubliclyVisible(
  status: "draft" | "published",
  category: { isVisible: boolean } | null,
): boolean {
  return status === "published" && (category === null || category.isVisible);
}
