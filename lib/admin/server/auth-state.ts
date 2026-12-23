import "server-only";
import { getPinHash } from "@/lib/auth/credentials";
import { getAdminSession } from "@/lib/auth/guards";
import { getSetupToken, isDbConfigured } from "@/lib/env";
import { describeError } from "@/lib/http/describe-error";

/** What GET /api/admin/auth/session reports, for the sign-in and setup pages. */
export async function getAuthState() {
  const state = {
    dbConfigured: isDbConfigured(),
    dbReachable: false,
    setupEnabled: getSetupToken() !== null,
    authenticated: false,
    pinConfigured: false,
  };
  if (!state.dbConfigured) return state;
  try {
    state.authenticated = (await getAdminSession()) !== null;
    state.pinConfigured = (await getPinHash()) !== null;
    state.dbReachable = true;
  } catch (error) {
    console.error("[admin]", describeError(error));
  }
  return state;
}
