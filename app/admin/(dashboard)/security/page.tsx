import type { Metadata } from "next";
import { Suspense } from "react";
import { AccessCodePanel } from "@/components/admin/security/AccessCodePanel";
import { AttemptsPanel } from "@/components/admin/security/AttemptsPanel";
import { DevicesPanel } from "@/components/admin/security/DevicesPanel";
import { SignOutPanel } from "@/components/admin/security/SignOutPanel";
import { StatusPanel } from "@/components/admin/security/StatusPanel";
import { ListSkeleton } from "@/components/admin/ui/Feedback";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { Panel } from "@/components/admin/ui/Panel";
import { loadAttempts, loadHealth, loadSessions } from "@/lib/admin/server/security-data";
import { requireAdmin } from "@/lib/auth/guards";
import { MAX_FAILURES_PER_IP } from "@/lib/auth/rate-limit";

export const metadata: Metadata = { title: "Security" };
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The storage checks make real requests, so they stream in behind a skeleton.
async function Status() {
  return <StatusPanel initial={await loadHealth()} maxFailures={MAX_FAILURES_PER_IP} />;
}

// The pattern for every dashboard page: requireAdmin(), load on the server, hand to client parts.
export default async function SecurityPage() {
  const session = await requireAdmin();
  const [sessions, attempts] = await Promise.all([loadSessions(session), loadAttempts()]);

  return (
    <>
      <PageHeader
        number="10"
        eyebrow="System"
        title="Security"
        description="Your access code, the devices that hold a session, and the health of everything behind the site."
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-6">
          <AccessCodePanel />
          <DevicesPanel initial={sessions} />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <Suspense
            fallback={
              // As tall as the answer (its text wraps to more lines on narrow columns), with the rows
              // spread down it.
              <Panel
                eyebrow="Health"
                title="System status"
                className="min-h-[1025px] max-sm:min-h-[1125px] xl:min-h-[1114px] min-[1400px]:min-h-[1025px] [&>[role=status]]:flex-1 [&>[role=status]>div]:flex-1"
              >
                <ListSkeleton rows={9} label="Checking the system" />
              </Panel>
            }
          >
            <Status />
          </Suspense>
          <AttemptsPanel initial={attempts} />
        </div>
      </div>
      <SignOutPanel />
    </>
  );
}
