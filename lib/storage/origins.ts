/** `https://host[:port]` form of an origin, or null for anything else (including "*"). */
export function normaliseOrigin(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    const bare = url.pathname === "/" && !url.search && !url.hash && !url.username;
    return bare && !url.hostname.includes("*") ? url.origin : null;
  } catch {
    return null;
  }
}
