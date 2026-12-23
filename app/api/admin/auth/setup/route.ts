import { z } from "zod";
import { setDeviceCookie, setSessionCookie } from "@/lib/auth/cookies";
import { setupPin } from "@/lib/auth/flows";
import { ok, parseJson, publicAdminRoute } from "@/lib/http/admin-route";
import { clientIp, userAgent } from "@/lib/http/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({ setupToken: z.string().min(1).max(1024), pin: z.string().max(1024) });

export const POST = publicAdminRoute(async (req) => {
  const { setupToken, pin } = await parseJson(req, body);
  const origin = { ip: clientIp(req.headers), userAgent: userAgent(req.headers) };
  const { token, deviceToken } = await setupPin(setupToken, pin, origin);
  const response = ok({});
  setSessionCookie(req, response, token);
  setDeviceCookie(req, response, deviceToken);
  return response;
});
