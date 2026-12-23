import "server-only";
import { revalidateTag } from "next/cache";

export const CONTENT_TAG = "content";

/** Call from a route handler after any change that can show on a public page. */
export function revalidateContent(): void {
  revalidateTag(CONTENT_TAG);
}
