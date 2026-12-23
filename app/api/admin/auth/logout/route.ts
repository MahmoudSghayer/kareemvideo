import { clearSessionCookie } from "@/lib/auth/cookies";
import { revokeSession } from "@/lib/auth/session";
import { adminRoute, ok } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req, { session }) => {
  await revokeSession(session.id);
  const response = ok({});
  clearSessionCookie(req, response);
  return response;
});
