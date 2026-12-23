// Pure request helpers, safe for the edge runtime.

type HeaderReader = { get(name: string): string | null };

export function clientIp(headers: HeaderReader): string {
  const ip =
    headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";
  return ip.slice(0, 64);
}

export function userAgent(headers: HeaderReader): string | null {
  return headers.get("user-agent")?.slice(0, 400) ?? null;
}

function normalisedHost(protocol: string, host: string): string | null {
  try {
    return new URL(`${protocol}//${host}`).host;
  } catch {
    return null;
  }
}

/** CSRF check for state-changing requests. `requestHost` is the Host header. */
export function isSameOrigin(headers: HeaderReader, requestHost: string | null): boolean {
  const origin = headers.get("origin");
  if (origin === null) return headers.get("sec-fetch-site") === "same-origin";
  if (!requestHost) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  return parsed.host !== "" && parsed.host === normalisedHost(parsed.protocol, requestHost);
}
