"use client";

import { api, isApiError } from "@/lib/admin/api";
import { deviceKind, summariseUserAgent } from "@/lib/admin/format";
import type { SessionDTO } from "@/lib/admin/types";
import { useResource } from "@/lib/admin/use-resource";
import { Icon } from "../icons";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { useConfirm } from "../ui/ConfirmDialog";
import { RelativeTime } from "../ui/Data";
import { ErrorNote } from "../ui/Feedback";
import { Panel } from "../ui/Panel";
import { useToast } from "../ui/Toast";
import { useSecurityChanged } from "./changed";

const ICONS = { phone: "phone", tablet: "phone", laptop: "laptop", desktop: "desktop" } as const;

export function DevicesPanel({ initial }: { initial: SessionDTO[] }) {
  const sessions = useResource<SessionDTO[]>("/api/admin/auth/sessions", { initialData: initial });
  useSecurityChanged(sessions.reload);
  const confirm = useConfirm();
  const toast = useToast();
  const list = sessions.data ?? [];
  const failed = (title: string, error: unknown) => toast.error(title, isApiError(error) ? error.message : undefined);

  const revoke = async (session: SessionDTO) => {
    const name = summariseUserAgent(session.userAgent);
    if (!(await confirm({ title: "Sign out this device?", body: `${name} will need the access code again.`, confirmLabel: "Sign it out", tone: "danger" }))) return;
    try {
      await api.delete(`/api/admin/auth/sessions/${session.id}`);
      sessions.mutate((all) => all.filter((s) => s.id !== session.id));
      toast.success("Device signed out", name);
    } catch (error) {
      failed("Could not sign that device out", error);
      await sessions.reload();
    }
  };

  const revokeOthers = async () => {
    if (
      !(await confirm({
        title: "Sign out everywhere else?",
        body: "Every other session ends, and every other remembered browser is forgotten.",
        confirmLabel: "Sign out others",
        tone: "danger",
      }))
    )
      return;
    try {
      await api.post("/api/admin/auth/sessions/revoke-others");
      toast.success("Signed out everywhere else");
      await sessions.reload();
    } catch (error) {
      failed("Could not sign the others out", error);
    }
  };

  return (
    <Panel
      eyebrow={`${list.length} ${list.length === 1 ? "session" : "sessions"}`}
      title="Signed-in devices"
      actions={
        // Stays available with one session: it also forgets browsers that are not signed in.
        <Button variant="secondary" size="sm" onClick={revokeOthers}>
          Sign out everywhere else
        </Button>
      }
    >
      <ErrorNote error={sessions.error} onRetry={sessions.reload} />
      <ul className="m-0 list-none p-0">
        {list.map((session) => (
          <li key={session.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-white/[.07] py-4">
            <span className="flex text-body">
              <Icon name={ICONS[deviceKind(session.userAgent)]} size={22} />
            </span>
            <span className="flex min-w-[180px] flex-1 flex-col gap-1">
              <span className="text-[14.5px] font-semibold text-ink">{summariseUserAgent(session.userAgent)}</span>
              <span className="break-all font-mono text-[11px] uppercase tracking-[.14em] text-mono">
                {session.ip ?? "Unknown address"} · {session.current ? "active now" : <RelativeTime value={session.lastSeenAt} />}
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[.14em] text-mono">
                Signed in <RelativeTime value={session.createdAt} />
              </span>
            </span>
            {session.current ? (
              <Badge tone="teal" dot>
                This device
              </Badge>
            ) : (
              <Button variant="danger" size="sm" aria-label={`Revoke ${summariseUserAgent(session.userAgent)}`} onClick={() => revoke(session)}>
                Revoke
              </Button>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
