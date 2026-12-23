import { z } from "zod";
import { readDeviceToken, setSessionCookie } from "@/lib/auth/cookies";
import { changePin } from "@/lib/auth/flows";
import { adminRoute, ok, parseJson } from "@/lib/http/admin-route";
import { clientIp } from "@/lib/http/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({ currentPin: z.string().min(1).max(1024), newPin: z.string().max(1024) });

export const POST = adminRoute(async (req, { session }) => {
  const { currentPin, newPin } = await parseJson(req, body);
  const device = readDeviceToken(req);
  const { token } = await changePin(session, currentPin, newPin, clientIp(req.headers), device);
  const response = ok({});
  setSessionCookie(req, response, token);
  return response;
});
