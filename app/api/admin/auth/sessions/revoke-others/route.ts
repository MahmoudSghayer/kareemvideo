import { readDeviceToken } from "@/lib/auth/cookies";
import { signOutOthers } from "@/lib/auth/flows";
import { adminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = adminRoute(async (req, { session }) => {
  await signOutOthers(session, readDeviceToken(req));
  return {};
});
