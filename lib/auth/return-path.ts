// Edge-safe: the middleware writes this header and the page guard reads it.
import { safeNextPath } from "@/lib/admin/next-path";

/** The address of the screen being asked for. Written by the middleware, never by the browser. */
export const PATH_HEADER = "x-ka-path";

/** The sign-in page, told where to return. Without a screen of its own it just says sign in. */
export function loginPathFor(path: string | null): string {
  const next = safeNextPath(path);
  return next === "/admin" ? "/admin/login" : `/admin/login?next=${encodeURIComponent(next)}`;
}
