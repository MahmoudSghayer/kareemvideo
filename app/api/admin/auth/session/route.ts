import { readDeviceToken, readSessionToken } from "@/lib/auth/cookies";
import { getPinHash } from "@/lib/auth/credentials";
import { findDeviceId } from "@/lib/auth/devices";
import { runningLockout } from "@/lib/auth/rate-limit";
import { findSession } from "@/lib/auth/session";
import { getSetupToken, isDbConfigured } from "@/lib/env";
import { publicAdminRoute } from "@/lib/http/admin-route";
import { clientIp } from "@/lib/http/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = publicAdminRoute(
  async (req) => {
    const dbConfigured = isDbConfigured();
    const token = dbConfigured ? readSessionToken(req) : null;
    const authenticated = token ? (await findSession(token)) !== null : false;
    const pinConfigured = dbConfigured ? (await getPinHash()) !== null : false;
    // Only what submitting a wrong code would say, so that a reload keeps showing the pause.
    const retryAfterSeconds =
      pinConfigured && !authenticated
        ? await runningLockout(clientIp(req.headers), await findDeviceId(readDeviceToken(req)))
        : null;
    return {
      ...(retryAfterSeconds === null ? {} : { retryAfterSeconds }),
      authenticated,
      pinConfigured,
      setupEnabled: getSetupToken() !== null,
      dbConfigured,
    };
  },
  { requireDb: false },
);
