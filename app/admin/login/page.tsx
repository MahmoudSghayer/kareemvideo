import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginScreen } from "@/components/admin/auth/LoginScreen";
import { NotConnected } from "@/components/admin/auth/NotConnected";
import { safeNextPath } from "@/lib/admin/next-path";
import { getAuthState } from "@/lib/admin/server/auth-state";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage(props: { searchParams: Promise<{ next?: string | string[] }> }) {
  const searchParams = await props.searchParams;
  const next = safeNextPath(searchParams.next);
  const state = await getAuthState();
  if (state.authenticated) redirect(next);
  if (!state.dbReachable) return <NotConnected configured={state.dbConfigured} />;
  if (!state.pinConfigured) redirect("/admin/setup");
  return <LoginScreen next={next} />;
}
