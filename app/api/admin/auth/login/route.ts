import { z } from "zod";
import { readDeviceToken, setDeviceCookie, setSessionCookie } from "@/lib/auth/cookies";
import { login } from "@/lib/auth/flows";
import { ok, parseJson, publicAdminRoute } from "@/lib/http/admin-route";
import { clientIp, userAgent } from "@/lib/http/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const body = z.object({ pin: z.string().min(1).max(1024) });

export const POST = publicAdminRoute(async (req) => {
  const { pin } = await parseJson(req, body);
  const origin = { ip: clientIp(req.headers), userAgent: userAgent(req.headers) };
  const { token, deviceToken } = await login(pin, origin, readDeviceToken(req));
  const response = ok({});
  setSessionCookie(req, response, token);
  setDeviceCookie(req, response, deviceToken);
  return response;
});
