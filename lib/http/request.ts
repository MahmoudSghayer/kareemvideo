// Pure request helpers, safe for the edge runtime.

type HeaderReader = { get(name: string): string | null };

/**
 * Address headers are only true behind a proxy that overwrites them. Anywhere else a visitor
 * can write them, so every request counts as one unknown address.
 */
/** Stands for every visitor at once, so nothing per-address may be keyed by it. */
export const UNKNOWN_ADDRESS = "unknown";

export function clientIp(headers: HeaderReader): string {
  if (!process.env.VERCEL && process.env.TRUST_PROXY_HEADERS !== "1") return UNKNOWN_ADDRESS;
  const ip =
    headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    UNKNOWN_ADDRESS;
  return ip.slice(0, 64);
}

/** What a counter is keyed by: one IPv6 subscriber holds a whole /64 and can rotate within it. */
export function addressKey(ip: string): string {
  if (!ip.includes(":")) return ip;
  let canonical: string;
  try {
    canonical = new URL(`http://[${ip.split("%")[0]}]`).hostname.slice(1, -1);
  } catch {
    return ip;
  }
  const [head = "", tail = ""] = canonical.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  // IPv4 written as IPv6 must not put every visitor into the same /64.
  if (groups.slice(0, 5).every((g) => g === "0") && groups[5] === "ffff") {
    return groups
      .slice(6)
      .flatMap((g) => [parseInt(g, 16) >> 8, parseInt(g, 16) & 255])
      .join(".");
  }
  return `${groups.slice(0, 4).join(":")}::/64`;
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
