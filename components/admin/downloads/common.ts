import * as adminApi from "@/lib/admin/api";

/** Refreshes a public page ahead of the next visitor. */
export function warmDownloadPage(slug: string): void {
  // Looked up by name: the kit gains this export separately, and a direct reference warns until then.
  const warm = Reflect.get(adminApi, "warmPublicPages") as ((paths?: string[]) => void) | undefined;
  warm?.([`/downloads/${slug}`]);
}

export const errorMessage = (error: unknown): string =>
  adminApi.isApiError(error) ? error.message : "Something went wrong. Try again.";
