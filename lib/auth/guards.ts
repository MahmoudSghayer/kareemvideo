import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { isDbConfigured } from "@/lib/env";
import { sessionCookieFor } from "./cookie-names";
import { loginPathFor, PATH_HEADER } from "./return-path";
import { findSession, type AdminSession } from "./session";

export type { AdminSession };

export async function getAdminSession(): Promise<AdminSession | null> {
  const requestHeaders = await headers();
  const { name } = sessionCookieFor({
    forwardedProto: requestHeaders.get("x-forwarded-proto"),
    host: requestHeaders.get("host"),
  });
  const token = (await cookies()).get(name)?.value;
  if (!token || !isDbConfigured()) return null;
  return findSession(token);
}

/** For server components and server actions. */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) redirect(loginPathFor((await headers()).get(PATH_HEADER)));
  return session;
}
