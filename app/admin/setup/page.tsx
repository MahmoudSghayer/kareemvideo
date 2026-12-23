import type { Metadata } from "next";
import { NotConnected } from "@/components/admin/auth/NotConnected";
import { SetupScreen } from "@/components/admin/auth/SetupScreen";
import { getAuthState } from "@/lib/admin/server/auth-state";

export const metadata: Metadata = { title: "Setup" };
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const state = await getAuthState();
  if (!state.dbReachable) return <NotConnected configured={state.dbConfigured} />;
  return <SetupScreen enabled={state.setupEnabled} reset={state.pinConfigured} />;
}
