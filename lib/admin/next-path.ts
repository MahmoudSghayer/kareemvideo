const FALLBACK = "/admin";

/** Only same-site paths inside the dashboard survive; everything else becomes /admin. */
export function safeNextPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/admin")) return FALLBACK;
  if (value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return FALLBACK;
  const url = new URL(value, "http://studio.invalid");
  if (url.origin !== "http://studio.invalid") return FALLBACK;
  // Checked after normalising, so "/admin/../x" cannot climb out.
  const path = url.pathname;
  if (path !== "/admin" && !path.startsWith("/admin/")) return FALLBACK;
  if (/^\/admin\/(login|setup)(\/|$)/.test(path)) return FALLBACK;
  return `${path}${url.search}${url.hash}`;
}
