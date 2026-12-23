"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/admin/icons";
import {
  Badge,
  Button,
  Dialog,
  ErrorNote,
  Field,
  IconButton,
  Input,
  Panel,
  SortableList,
  Switch,
  Textarea,
  useConfirm,
  useToast,
  type SessionUploads,
} from "@/components/admin/ui";
import { api, isApiError, type ApiError } from "@/lib/admin/api";
import { formatBytes } from "@/lib/admin/format";
import type { DownloadDetailDTO, DownloadVersionDTO } from "@/lib/content/types";
import { errorMessage } from "./common";
import { DropZone } from "./DropZone";
import { FileRow } from "./FileRow";
import { nextVersion, versionLabel } from "./model";
import type { Mutate } from "./mutate";

interface Shared {
  uploads: SessionUploads;
  mutate: Mutate;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Release dates are calendar days, so they are read in UTC. */
function releaseDay(iso: string) {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
const today = () => new Date().toLocaleDateString("en-CA");

/** Changelog, date and files of one version. Text and date save when left. */
function VersionBody({ version, uploads, mutate, drop = true }: Shared & { version: DownloadVersionDTO; drop?: boolean }) {
  const [changelog, setChangelog] = useState(version.changelog ?? "");
  const [date, setDate] = useState(version.releasedAt.slice(0, 10));
  useEffect(() => setChangelog(version.changelog ?? ""), [version.changelog]);
  useEffect(() => setDate(version.releasedAt.slice(0, 10)), [version.releasedAt]);
  const path = `/api/admin/download-versions/${version.id}`;
  const name = versionLabel(version.version);

  const saveChangelog = () => {
    if (changelog.trim() !== (version.changelog ?? "")) void mutate("patch", path, { changelog }, "Notes saved");
  };
  const saveDate = () => {
    if (date && date !== version.releasedAt.slice(0, 10)) void mutate("patch", path, { releasedAt: date }, "Release date saved");
    else setDate(version.releasedAt.slice(0, 10));
  };
  const attach = (asset: { id: string }) => mutate("post", `${path}/files`, { assetId: asset.id }, "File added");
  // Rejecting puts the old order back; `mutate` has already said why.
  const reorder = async (ids: string[]) => {
    if (!(await mutate("post", `${path}/files/reorder`, { ids }))) throw new Error("reorder failed");
  };

  return (
    <div className="flex flex-col gap-4">
      <Field label={`What changed in ${name}`} hint="Plain text. Saved when you leave the box.">
        <Textarea value={changelog} onChange={(e) => setChangelog(e.target.value)} onBlur={saveChangelog} maxLength={10_000} rows={2} />
      </Field>
      <Field label="Release date" className="max-w-[220px]">
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} onBlur={saveDate} />
      </Field>
      <SortableList
        items={version.files}
        getLabel={(f) => f.asset.originalName}
        onReorder={reorder}
        onError={() => {}}
        disabled={version.files.length < 2}
        className="flex flex-col gap-2.5"
        renderItem={(file, { handle }) => <FileRow file={file} handle={handle} uploads={uploads} mutate={mutate} />}
      />
      {drop && <DropZone uploads={uploads} onAsset={attach} title={`Drop files to add them to ${name}`} />}
    </div>
  );
}

function NewVersionDialog({
  download,
  open,
  onClose,
  onCreated,
}: {
  download: DownloadDetailDTO;
  open: boolean;
  onClose: () => void;
  onCreated: (next: DownloadDetailDTO) => void;
}) {
  const toast = useToast();
  const [version, setVersion] = useState("");
  const [changelog, setChangelog] = useState("");
  const [releasedAt, setReleasedAt] = useState("");
  const [makeCurrent, setMakeCurrent] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const current = download.versions.find((v) => v.isCurrent) ?? download.versions[0];
    setVersion(nextVersion(current?.version, download.versions.map((v) => v.version)));
    setChangelog("");
    setReleasedAt(today());
    setMakeCurrent(true);
    setError(null);
    // Only on opening: a background refresh must not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ download: DownloadDetailDTO }>(`/api/admin/downloads/${download.id}/versions`, {
        version,
        changelog,
        releasedAt,
        makeCurrent,
      });
      onCreated(result.download);
      toast.success(`${versionLabel(version)} created`, "Now add its files.");
      onClose();
    } catch (cause) {
      if (isApiError(cause)) setError(cause);
      else toast.error("Could not create the version", errorMessage(cause));
    }
    setBusy(false);
  };

  const versionError = error?.code === "version_exists" ? error.message : error?.fields?.version?.[0];
  return (
    <Dialog open={open} onClose={onClose} title="New version">
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label="Version" required error={versionError}>
          <Input value={version} onChange={(e) => setVersion(e.target.value)} maxLength={32} data-autofocus="" />
        </Field>
        <Field label="What changed" error={error?.fields?.changelog?.[0]}>
          <Textarea value={changelog} onChange={(e) => setChangelog(e.target.value)} maxLength={10_000} />
        </Field>
        <Field label="Release date" error={error?.fields?.releasedAt?.[0]}>
          <Input type="date" value={releasedAt} onChange={(e) => setReleasedAt(e.target.value)} />
        </Field>
        <Switch checked={makeCurrent} onChange={setMakeCurrent} label="Make it the current version" description="The one the Download button serves" />
        {error && !versionError && !error.fields && <ErrorNote error={error} />}
        <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Create version
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function OlderVersion({ version, uploads, mutate }: Shared & { version: DownloadVersionDTO }) {
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const name = versionLabel(version.version);
  const path = `/api/admin/download-versions/${version.id}`;
  const size = version.files.reduce((sum, f) => sum + f.asset.sizeBytes, 0);
  const remove = async () => {
    const body = version.files.length
      ? `${name} and its ${version.files.length} file${version.files.length === 1 ? "" : "s"} are deleted from storage.`
      : `${name} is deleted.`;
    if (await confirm({ title: `Delete ${name}?`, body, confirmLabel: "Delete", tone: "danger" })) {
      await mutate("delete", path, undefined, `${name} deleted`);
    }
  };
  return (
    <li data-version={version.version} className="flex flex-col gap-4 border-t border-white/[.07] py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="w-16 flex-none font-anton text-[22px] text-body">{name}</span>
        <span className="flex min-w-[150px] flex-1 flex-col gap-1">
          <span className="truncate text-[13.5px] text-body">{version.changelog?.split("\n")[0] || "No notes"}</span>
          <span className="font-mono text-[11px] uppercase tracking-[.14em] text-mono">
            {releaseDay(version.releasedAt)} · {version.files.length} file{version.files.length === 1 ? "" : "s"} · {formatBytes(size)}
          </span>
        </span>
        <Button variant="secondary" size="sm" onClick={() => mutate("patch", path, { isCurrent: true }, `${name} is now current`)}>
          Make current
        </Button>
        <Button variant="ghost" size="sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? "Close" : "Manage files"}
        </Button>
        <IconButton icon="trash" tone="danger" label={`Delete ${name}`} onClick={remove} />
      </div>
      {open && <VersionBody version={version} uploads={uploads} mutate={mutate} />}
    </li>
  );
}

export function VersionsPanel({
  download,
  uploads,
  mutate,
  onDownload,
}: Shared & { download: DownloadDetailDTO; onDownload: (next: DownloadDetailDTO) => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [adding, setAdding] = useState(false);
  const current = download.versions.find((v) => v.isCurrent);
  const older = download.versions.filter((v) => v !== current);
  // Visitors are served the latest version that has files while the current one is still empty.
  const standIn = older.find((v) => v.files.length > 0);

  // Where the files being uploaded belong: the current version as it was when they were dropped.
  const target = useRef<string | null>(null);
  // The first files create "1.0" themselves; files dropped together share that one request.
  const [first] = useState(() => ({ pending: null as Promise<string | null> | null }));
  const attach = async (asset: { id: string }) => {
    if (target.current) return mutate("post", `/api/admin/download-versions/${target.current}/files`, { assetId: asset.id }, "File added");
    first.pending ??= api
      .post<{ download: DownloadDetailDTO }>(`/api/admin/downloads/${download.id}/versions`, { version: "1.0", releasedAt: today() })
      .then((result) => {
        onDownload(result.download);
        return result.download.versions[0]?.id ?? null;
      })
      .catch((error) => {
        toast.error("Could not create version 1.0", errorMessage(error));
        first.pending = null;
        return null;
      });
    const id = await first.pending;
    return id ? mutate("post", `/api/admin/download-versions/${id}/files`, { assetId: asset.id }, "File added") : false;
  };

  const removeCurrent = async () => {
    if (!current) return;
    const name = versionLabel(current.version);
    const next = older[0];
    const body = `Its files are deleted from storage. ${next ? `${versionLabel(next.version)}, the latest one left, becomes current.` : "There will be no version left, so visitors will not see this download."}`;
    if (await confirm({ title: `Delete ${name}?`, body, confirmLabel: "Delete", tone: "danger" })) {
      await mutate("delete", `/api/admin/download-versions/${current.id}`, undefined, `${name} deleted`);
    }
  };

  return (
    <Panel
      id="files"
      eyebrow="What people get"
      title="Files & versions"
      actions={
        download.versions.length > 0 && (
          <Button variant="secondary" size="sm" icon="plus" onClick={() => setAdding(true)} className="!text-orange-light">
            New version
          </Button>
        )
      }
    >
      <datalist id="ka-platforms">
        <option value="All platforms" />
        <option value="Windows" />
        <option value="macOS" />
        <option value="Linux" />
      </datalist>
      {current && current.files.length === 0 && (
        <p role="alert" className="m-0 flex items-center gap-3 rounded-2xl border border-danger/30 bg-danger/[.08] px-4 py-3 text-[14px] text-ink">
          <Icon name="alert" className="flex-none text-danger" />
          <span>
            {versionLabel(current.version)} is current and has no file.{" "}
            {standIn
              ? `Until you add one below, visitors still get ${versionLabel(standIn.version)}.`
              : "Visitors cannot see this download until you add one below."}
          </span>
        </p>
      )}
      {current ? (
        <div data-version={current.version} data-current="" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="ka-text-brand font-anton text-[46px] leading-none">{versionLabel(current.version)}</span>
            <Badge tone="teal">Current</Badge>
            <span className="font-mono text-[11px] uppercase tracking-[.14em] text-mono">{releaseDay(current.releasedAt)}</span>
            <IconButton icon="trash" tone="danger" label={`Delete ${versionLabel(current.version)}`} onClick={removeCurrent} className="ml-auto" />
          </div>
          <VersionBody key={current.id} version={current} uploads={uploads} mutate={mutate} drop={false} />
        </div>
      ) : (
        download.versions.length === 0 && (
          <p className="m-0 text-[14.5px] text-body">
            <strong className="font-semibold text-ink">Drop the files people should get.</strong> Version 1.0 is created for you with the first one.
          </p>
        )
      )}
      {/* One zone for both cases: it must stay mounted while version 1.0 appears, or queued uploads are cancelled. */}
      {(current || download.versions.length === 0) && (
        <DropZone
          uploads={uploads}
          onAsset={attach}
          onFiles={() => {
            target.current = current?.id ?? null;
          }}
          title={current ? `Drop files to add them to ${versionLabel(current.version)}` : "Drop files to start version 1.0"}
        />
      )}
      {older.length > 0 && (
        <div className="flex flex-col gap-1">
          <h3 className="m-0 pb-2 font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">{current ? "Older versions" : "Versions"}</h3>
          <ul className="m-0 list-none p-0">
            {older.map((v) => (
              <OlderVersion key={v.id} version={v} uploads={uploads} mutate={mutate} />
            ))}
          </ul>
        </div>
      )}
      <NewVersionDialog download={download} open={adding} onClose={() => setAdding(false)} onCreated={onDownload} />
    </Panel>
  );
}
