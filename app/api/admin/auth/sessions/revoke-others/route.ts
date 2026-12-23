import { readDeviceToken, setSessionCookie } from "@/lib/auth/cookies";
import { signOutOthers } from "@/lib/auth/flows";
import { adminRoute, ok } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req, { session }) => {
  const { token } = await signOutOthers(session, readDeviceToken(req));
  const response = ok({});
  setSessionCookie(req, response, token, session.expiresAt);
  return response;
});
