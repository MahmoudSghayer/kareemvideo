import { isApiError, warmPublicPages } from "@/lib/admin/api";

/** Refreshes a public page ahead of the next visitor. */
export function warmDownloadPage(slug: string): void {
  warmPublicPages([`/downloads/${slug}`]);
}

export const errorMessage = (error: unknown): string =>
  isApiError(error) ? error.message : "Something went wrong. Try again.";
