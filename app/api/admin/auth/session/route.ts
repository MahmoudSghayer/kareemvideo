import { readSessionToken } from "@/lib/auth/cookies";
import { getPinHash } from "@/lib/auth/credentials";
import { findSession } from "@/lib/auth/session";
import { getSetupToken, isDbConfigured } from "@/lib/env";
import { publicAdminRoute } from "@/lib/http/admin-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = publicAdminRoute(
  async (req) => {
    const dbConfigured = isDbConfigured();
    const token = dbConfigured ? readSessionToken(req) : null;
    return {
      authenticated: token ? (await findSession(token)) !== null : false,
      pinConfigured: dbConfigured ? (await getPinHash()) !== null : false,
      setupEnabled: getSetupToken() !== null,
      dbConfigured,
    };
  },
  { requireDb: false },
);
