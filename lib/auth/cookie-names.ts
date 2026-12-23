// Imported by the edge middleware: no Node or database imports here.

export const SECURE_SESSION_COOKIE = "__Host-ka_session";
export const LOCAL_SESSION_COOKIE = "ka_session";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
export const SECURE_DEVICE_COOKIE = "__Host-ka_device";
export const LOCAL_DEVICE_COOKIE = "ka_device";
export const DEVICE_MAX_AGE_SECONDS = 400 * 24 * 60 * 60;

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1"]);

export interface CookieRequest {
  forwardedProto: string | null;
  urlProtocol?: string | null;
  host: string | null;
}

function isLocalHttp(request: CookieRequest): boolean {
  const https =
    request.forwardedProto?.split(",")[0]?.trim().toLowerCase() === "https" ||
    request.urlProtocol === "https:";
  const hostname = (request.host ?? "").replace(/:\d+$/, "").toLowerCase();
  return !https && LOCAL_HOSTNAMES.has(hostname);
}

// Any other plain-HTTP host still gets the Secure cookie, which the browser drops.
export function sessionCookieFor(request: CookieRequest): { name: string; secure: boolean } {
  return isLocalHttp(request)
    ? { name: LOCAL_SESSION_COOKIE, secure: false }
    : { name: SECURE_SESSION_COOKIE, secure: true };
}

export function deviceCookieFor(request: CookieRequest): { name: string; secure: boolean } {
  return isLocalHttp(request)
    ? { name: LOCAL_DEVICE_COOKIE, secure: false }
    : { name: SECURE_DEVICE_COOKIE, secure: true };
}
