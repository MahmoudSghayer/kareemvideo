import { NextResponse, type NextRequest } from "next/server";
import { sessionCookieFor } from "@/lib/auth/cookie-names";
import { PATH_HEADER } from "@/lib/auth/return-path";

export const config = { matcher: ["/admin/:path*", "/api/admin/:path*"] };

const PUBLIC_PATHS = new Set([
  "/admin/login",
  "/admin/setup",
  "/api/admin/auth/login",
  "/api/admin/auth/setup",
  "/api/admin/auth/session",
]);

// Only checks that a cookie is present; requireAdmin()/adminRoute() do the real validation.
// `search` arrives without the router's own parameters, so it is the screen's address.
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const path = pathname.replace(/\/+$/, "") || "/";
  const { name } = sessionCookieFor({
    forwardedProto: req.headers.get("x-forwarded-proto"),
    urlProtocol: req.nextUrl.protocol,
    host: req.headers.get("host"),
  });

  // Set here on every request, so the page can trust it: the browser's own value is dropped.
  const headers = new Headers(req.headers);
  headers.set(PATH_HEADER, `${pathname}${search}`);

  let response: NextResponse;
  if (PUBLIC_PATHS.has(path) || req.cookies.get(name)?.value) {
    response = NextResponse.next({ request: { headers } });
  } else if (path === "/api/admin" || path.startsWith("/api/admin/")) {
    response = NextResponse.json(
      { ok: false, error: { code: "unauthenticated", message: "Sign in to continue." } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  } else {
    const login = req.nextUrl.clone();
    login.pathname = "/admin/login";
    login.search = "";
    login.searchParams.set("next", `${pathname}${search}`);
    response = NextResponse.redirect(login);
  }
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}
