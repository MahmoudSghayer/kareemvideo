"use client";

import { useState, type ReactNode } from "react";
import { api, isApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { formatBytes } from "@/lib/admin/format";
import type { HealthDTO } from "@/lib/admin/types";
import { useResource } from "@/lib/admin/use-resource";
import { Icon, type IconName } from "../icons";
import { Dot } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Notice } from "../ui/Composite";
import { CopyButton } from "../ui/Data";
import { ErrorNote } from "../ui/Feedback";
import { Panel } from "../ui/Panel";
import { useToast } from "../ui/Toast";

const STORAGE_VARIABLES = [
  "R2_ACCOUNT_ID (or R2_ENDPOINT)",
  "R2_ACCESS_KEY_ID",
  "R2_SECRET_ACCESS_KEY",
  "R2_PUBLIC_BUCKET",
  "R2_PRIVATE_BUCKET",
  "R2_PUBLIC_BASE_URL",
];

function Row({ icon, title, detail, children }: { icon: IconName; title: string; detail: ReactNode; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-white/[.07] py-3.5">
      <span className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,.12),rgba(255,255,255,.02)_70%)] text-body">
        <Icon name={icon} />
      </span>
      <span className="flex min-w-[130px] flex-1 flex-col gap-0.5">
        <span className="text-[14.5px] font-semibold text-ink">{title}</span>
        <span className="break-words text-[12.5px] text-muted">{detail}</span>
      </span>
      {children}
    </li>
  );
}

function State({ ok, label, warn }: { ok: boolean; label: string; warn?: boolean }) {
  return (
    <span className={cx("flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[.2em]", ok ? "text-success" : warn ? "text-[#FFC15C]" : "text-danger")}>
      <Dot glow />
      {label}
    </span>
  );
}

interface CorsFailure {
  rules: string;
}

export function StatusPanel({ initial, maxFailures }: { initial: HealthDTO; maxFailures: number }) {
  const health = useResource<HealthDTO>("/api/admin/system/health", { initialData: initial });
  const toast = useToast();
  const [allowing, setAllowing] = useState(false);
  const [blocked, setBlocked] = useState<CorsFailure | null>(null);
  const { db, storage, setupTokenPresent, clientAddress, uploadLimits } = health.data ?? initial;

  const addressSeen = clientAddress === "seen";
  const healthy = db.ok && storage.publicBucket.ok && storage.privateBucket.ok && storage.publicUrl.ok && storage.presignedUpload.ok && addressSeen;
  const problem = (check: { error?: string }) => (check.error ? ` · ${check.error}` : "");

  const allow = async () => {
    setAllowing(true);
    setBlocked(null);
    try {
      const { origins } = await api.post<{ origins: string[] }>("/api/admin/system/storage-cors", {});
      toast.success("Uploads allowed", origins.join(", "));
    } catch (error) {
      if (isApiError(error) && error.code === "cors_not_permitted") {
        setBlocked({ rules: JSON.stringify(error.details.corsRules, null, 2) });
      } else {
        toast.error("Could not update the buckets", isApiError(error) ? error.message : undefined);
      }
    } finally {
      setAllowing(false);
    }
  };

  return (
    <Panel
      eyebrow="Health"
      title="System status"
      actions={<State ok={healthy} label={healthy ? "All good" : "Needs attention"} />}
    >
      <ErrorNote error={health.error} onRetry={health.reload} />
      <ul className="m-0 list-none p-0" aria-busy={health.loading}>
        <Row icon="lock" title="Sign-in & sessions" detail={`Locks after ${maxFailures} wrong tries`}>
          <State ok={db.ok} label={db.ok ? "Ready" : "Down"} />
        </Row>
        <Row icon="database" title="Database" detail={db.error ?? `Postgres · ${db.latencyMs} ms`}>
          <State ok={db.ok} label={db.ok ? "Online" : "Offline"} />
        </Row>
        {storage.configured ? (
          <>
            <Row icon="cloud" title="Public media" detail={`R2 bucket · public files${problem(storage.publicBucket)}`}>
              <State ok={storage.publicBucket.ok} label={storage.publicBucket.ok ? "Online" : "Failing"} />
            </Row>
            <Row icon="globe" title="Public address" detail={`Visitors can load media${problem(storage.publicUrl)}`}>
              <State ok={storage.publicUrl.ok} label={storage.publicUrl.ok ? "Reachable" : "Failing"} />
            </Row>
            <Row icon="files" title="Private downloads" detail={`R2 bucket · signed links${problem(storage.privateBucket)}`}>
              <State ok={storage.privateBucket.ok} label={storage.privateBucket.ok ? "Online" : "Failing"} />
            </Row>
          </>
        ) : (
          <Row icon="cloud" title="File storage" detail="Not connected yet">
            <State ok={false} label="Not set up" />
          </Row>
        )}
        <Row
          icon="upload"
          title="Upload self-test"
          detail={
            storage.presignedUpload.ok
              ? "A test upload went through"
              : storage.configured
                ? `Browser uploads will fail${problem(storage.presignedUpload)}`
                : "Needs file storage"
          }
        >
          <span className="flex items-center gap-3">
            <State ok={storage.presignedUpload.ok} label={storage.presignedUpload.ok ? "Passed" : "Failed"} />
            <Button variant="secondary" size="sm" loading={health.loading} onClick={health.reload}>
              Run again
            </Button>
          </span>
        </Row>
        <Row
          icon="info"
          title="Upload limits"
          detail={`Images ${formatBytes(uploadLimits.imageBytes)} · videos ${formatBytes(uploadLimits.videoBytes)} · downloads ${formatBytes(uploadLimits.downloadBytes)}`}
        >
          {null}
        </Row>
        <Row icon="eye" title="Visitor addresses" detail={addressSeen ? "Visitors can be told apart" : "The site cannot tell visitors apart"}>
          <State ok={addressSeen} warn label={addressSeen ? "Seen" : "Unknown"} />
        </Row>
        <Row icon="key" title="Setup token" detail={setupTokenPresent ? "Present in the environment" : "Not set; the setup page is closed"}>
          <span className={cx("flex items-center gap-2 font-mono text-[11px] font-medium uppercase tracking-[.2em]", setupTokenPresent ? "text-[#FFC15C]" : "text-success")}>
            <Dot glow />
            {setupTokenPresent ? "Open" : "Closed"}
          </span>
        </Row>
      </ul>

      {!addressSeen && (
        <Notice icon="alert" tone="amber" title="Sign-in protection and download counts are less precise.">
          The site cannot tell visitors apart. On Vercel, turn on &ldquo;Automatically expose System Environment Variables&rdquo;. Elsewhere, set{" "}
          <code className="break-all font-mono text-[12.5px]">TRUST_PROXY_HEADERS=1</code> behind a proxy that overwrites the address headers.
        </Notice>
      )}

      {setupTokenPresent && (
        <Notice icon="alert" tone="amber" title="Remove the setup token when you are done.">
          Anyone holding it can reset your access code. Delete ADMIN_SETUP_TOKEN from the environment.
        </Notice>
      )}

      {!storage.configured && (
        <div className="flex flex-col gap-2 text-[13.5px] text-body">
          <span>Add these variables to the environment, then redeploy:</span>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 font-mono text-[12.5px] text-teal-light">
            {STORAGE_VARIABLES.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      )}

      {storage.configured && (
        <div className="flex flex-col items-start gap-2.5">
          <Button variant="secondary" size="sm" icon="upload" loading={allowing} onClick={allow}>
            Allow uploads from this site
          </Button>
          <p className="m-0 text-[12.5px] leading-relaxed text-muted">
            Tells both storage buckets to accept files sent by your browser from this address, replacing their current CORS rules.
          </p>
        </div>
      )}

      {blocked && (
        <div role="alert" className="flex flex-col gap-3 rounded-2xl border border-[#FFC15C]/30 bg-[#FFC15C]/[.06] p-4">
          <p className="m-0 text-[14px] font-semibold text-ink">Your storage key cannot change bucket settings. Add the rule by hand:</p>
          <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[13.5px] text-body">
            <li>Open the Cloudflare dashboard and go to R2.</li>
            <li>Open the public bucket, then Settings, then CORS policy.</li>
            <li>Paste the text below and save.</li>
            <li>Do the same for the private bucket.</li>
          </ol>
          <pre tabIndex={0} className="m-0 max-h-64 overflow-auto rounded-xl bg-black/40 p-3 font-mono text-[12px] leading-relaxed text-teal-light">
            {blocked.rules}
          </pre>
          <CopyButton value={blocked.rules} label="Copy rule" className="self-start" />
        </div>
      )}
    </Panel>
  );
}
