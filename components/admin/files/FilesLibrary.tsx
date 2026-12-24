"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/admin/icons";
import {
  Badge,
  Button,
  buttonClass,
  CopyButton,
  Drawer,
  EmptyState,
  ErrorNote,
  IconButton,
  Input,
  PageHeader,
  Panel,
  RelativeTime,
  SegmentedControl,
  Select,
  Skeleton,
  useConfirm,
  useToast,
} from "@/components/admin/ui";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { AssetPreview } from "@/components/admin/ui/UploadParts";
import { api, isAbortError, type ApiError, sessionHasEnded } from "@/lib/admin/api";
import { useResource } from "@/lib/admin/use-resource";
import { cx } from "@/lib/admin/cx";
import { formatBytes, formatDateTime } from "@/lib/admin/format";
import type { AssetAdminDTO, StatsOverview } from "@/lib/content/types";
import { errorMessage } from "../downloads/common";
import { assetsPath, facts, findBroken, measure, NO_FILTERS, USAGE_LABEL, usedIn, type Filters } from "./model";

type Page = { assets: AssetAdminDTO[]; nextCursor: string | null };
type Storage = StatsOverview["storage"] & { files: number };
type Stats = Pick<StatsOverview, "storage" | "counts">;

const KINDS: { value: Filters["kind"]; label: string }[] = [
  { value: "", label: "All kinds" },
  { value: "image", label: "Images" },
  { value: "video", label: "Videos" },
  { value: "archive", label: "Archives" },
  { value: "document", label: "Documents" },
  { value: "code", label: "Code" },
  { value: "other", label: "Other" },
];

function Summary({ storage }: { storage: Storage }) {
  const share = storage.totalBytes ? (storage.publicBytes / storage.totalBytes) * 100 : 0;
  return (
    <Panel className="!gap-4">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <span className="font-anton text-[52px] leading-none text-ink">{formatBytes(storage.totalBytes)}</span>
        <span className="pb-1 font-mono text-[11px] uppercase tracking-[.2em] text-mono">
          {storage.files.toLocaleString("en-GB")} file{storage.files === 1 ? "" : "s"}
        </span>
      </div>
      <div aria-hidden="true" className="flex h-3 gap-[3px] overflow-hidden rounded-full bg-white/[.06]">
        {storage.totalBytes > 0 && (
          <>
            <span className="h-full bg-[#1A9FA6]" style={{ width: `${share}%` }} />
            <span className="h-full flex-1 bg-[#E8601F]" />
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-x-7 gap-y-1 text-[13.5px] text-body">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#1A9FA6]" />
          Public media <span className="font-mono text-[12px] text-ink">{formatBytes(storage.publicBytes)}</span>
        </span>
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-[#E8601F]" />
          Private downloads <span className="font-mono text-[12px] text-ink">{formatBytes(storage.privateBytes)}</span>
        </span>
      </div>
    </Panel>
  );
}

function Maintenance({ storage, onDone }: { storage: Storage; onDone: () => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const jobs = [
    {
      key: "unused",
      count: storage.unusedCount,
      label: `Unused files: ${storage.unusedCount} (${formatBytes(storage.unusedBytes)})`,
      action: "Delete unused",
      title: "Delete unused files?",
      body: "Every file that nothing on the site uses is deleted for good. Files uploaded in the last hour are kept, in case a form has not been saved yet.",
    },
    {
      key: "pending",
      count: storage.pendingCount,
      label: `Unfinished uploads: ${storage.pendingCount}`,
      action: "Clear",
      title: "Clear unfinished uploads?",
      body: "Uploads that stopped part-way and are now too old to finish are removed. One that is still running is left alone.",
    },
    {
      key: "deleting",
      count: storage.deletingCount,
      label: `Deletions to retry: ${storage.deletingCount}`,
      action: "Retry",
      title: "Retry deletions?",
      body: "Files that could not be removed from storage earlier are tried again.",
    },
  ] as const;

  const run = async (job: (typeof jobs)[number]) => {
    if (!(await confirm({ title: job.title, body: job.body, confirmLabel: job.action, tone: "danger" }))) return;
    setBusy(job.key);
    try {
      const { deleted, failed, kept } = await api.post<{ deleted: number; failed: number; kept: number }>("/api/admin/assets/cleanup", { [job.key]: true });
      const parts = [`${deleted} deleted`, failed ? `${failed} could not be deleted` : "", kept ? `${kept} kept (uploaded in the last hour)` : ""];
      (failed ? toast.error : toast.success)("Clean-up finished", parts.filter(Boolean).join(" · "));
    } catch (error) {
      toast.error("Clean-up failed", errorMessage(error));
    }
    setBusy(null);
    onDone();
  };

  return (
    <Panel eyebrow="Housekeeping" title="Maintenance">
      <ul className="m-0 flex list-none flex-col p-0">
        {jobs.map((job) => (
          <li key={job.key} data-job={job.key} className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[.07] py-3 text-[14px]">
            <span className={job.count ? "text-ink" : "text-muted"}>{job.label}</span>
            <Button variant="secondary" size="sm" disabled={!job.count || busy !== null} loading={busy === job.key} onClick={() => run(job)}>
              {job.action}
            </Button>
          </li>
        ))}
      </ul>
      <p className="m-0 text-[12.5px] text-mono">Unused files are removed automatically after two days.</p>
    </Panel>
  );
}

const UsageLine = ({ asset }: { asset: AssetAdminDTO }) =>
  asset.usage.length ? (
    <span className="truncate text-[12.5px] text-muted">
      Used in{" "}
      <Link href={asset.usage[0]!.adminPath} className="!text-teal hover:underline">
        {asset.usage[0]!.title}
      </Link>
      {asset.usage.length > 1 ? ` +${asset.usage.length - 1}` : ""}
    </span>
  ) : (
    <Badge tone="amber">Unused</Badge>
  );

const Where = ({ asset }: { asset: AssetAdminDTO }) => (
  <Badge tone={asset.bucket === "public" ? "teal" : "orange"}>{asset.bucket === "public" ? "Public" : "Private"}</Badge>
);

export function FilesLibrary({ first, stats }: { first: Page; stats: Stats }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const totals = useResource<Stats>("/api/admin/stats/overview", { initialData: stats });
  const { storage: bytes, counts } = totals.data ?? stats;
  const storage: Storage = { ...bytes, files: counts.files };
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [assets, setAssets] = useState(first.assets);
  const [cursor, setCursor] = useState(first.nextCursor);
  const [loading, setLoading] = useState<"first" | "more" | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [brokenCount, setBrokenCount] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const open = assets.find((a) => a.id === openId);
  const filtered = JSON.stringify(filters) !== JSON.stringify(NO_FILTERS);

  const load = useCallback(async (next: Filters, after?: string) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setLoading(after ? "more" : "first");
    setError(null);
    try {
      const get = (path: string) => api.get<Page>(path, { signal: controller.signal });
      const page =
        next.usage === "broken"
          ? { assets: await findBroken(next, get), nextCursor: null }
          : await get(assetsPath(next, after));
      setAssets((old) => (after ? [...old, ...page.assets] : page.assets));
      setCursor(page.nextCursor);
    } catch (cause) {
      if (isAbortError(cause)) return;
      setError(cause as ApiError);
    }
    setLoading(null);
  }, []);

  // Also on arrival: the server copy may come from the router's cache.
  useEffect(() => {
    const timer = setTimeout(() => void load(filters), filters.q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [filters, load]);

  // The chip only exists when there is something behind it.
  useEffect(() => {
    let live = true;
    findBroken(NO_FILTERS, (path) => api.get<Page>(path)).then(
      (found) => live && setBrokenCount(found.length),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [totals.data]);

  const set = (change: Partial<Filters>) => setFilters((f) => ({ ...f, ...change }));

  const remove = async (asset: AssetAdminDTO) => {
    if (!(await confirm({ title: "Delete file?", body: `“${asset.originalName}” is removed from storage for good.`, confirmLabel: "Delete", tone: "danger" }))) return;
    try {
      await api.delete(`/api/admin/assets/${asset.id}`);
      setAssets((list) => list.filter((a) => a.id !== asset.id));
      setOpenId(null);
      toast.success("Deleted", asset.originalName);
    } catch (cause) {
      toast.error("Could not delete", errorMessage(cause));
      void load(filters);
    }
    if (!sessionHasEnded()) {
      void totals.reload();
      router.refresh();
    }
  };

  const actions = (asset: AssetAdminDTO) => (
    <span className="flex flex-none items-center gap-1">
      {asset.url && (
        <IconButton
          icon="copy"
          label={`Copy public link of ${asset.originalName}`}
          onClick={() =>
            navigator.clipboard.writeText(asset.url!).then(
              () => toast.success("Link copied"),
              () => toast.error("Could not copy", asset.url!),
            )
          }
        />
      )}
      {!asset.broken && <a
        href={`/api/admin/assets/${asset.id}/download`}
        target="_blank"
        rel="noopener"
        aria-label={`Download ${asset.originalName}`}
        title="Download"
        className="flex h-11 w-11 items-center justify-center rounded-full !text-muted hover:bg-white/[.07] hover:!text-ink lg:h-9 lg:w-9"
      >
        <Icon name="downloads" size={17} />
      </a>}
      <IconButton
        icon="trash"
        tone="danger"
        label={asset.usage.length ? `Cannot delete: used in ${usedIn(asset)}` : `Delete ${asset.originalName}`}
        disabled={asset.usage.length > 0}
        onClick={() => remove(asset)}
      />
    </span>
  );

  const replace = (asset: AssetAdminDTO) =>
    asset.usage[0] ? (
      <Button variant="secondary" size="sm" icon="upload" href={asset.usage[0].adminPath}>
        Replace
      </Button>
    ) : undefined;

  const thumb = (asset: AssetAdminDTO, className: string) => (
    <button type="button" onClick={() => setOpenId(asset.id)} aria-label={`Details of ${asset.originalName}`} className={cx("block", className)}>
      <AssetPreview
        src={asset.kind === "image" ? asset.url : null}
        kind={asset.kind}
        ext={asset.ext}
        purpose={asset.purpose}
        className="h-full w-full rounded-2xl bg-gradient-to-br from-white/[.07] via-white/[.02] to-teal/[.1] [&_img]:[content-visibility:auto]"
      />
    </button>
  );

  return (
    <>
      <PageHeader
        number="07"
        eyebrow="Library"
        title="Files"
        description="Everything stored for your site. Files are added from a cut, a download or a client; a loose one would be cleaned away."
      />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <Summary storage={storage} />
        <Maintenance
          storage={storage}
          onDone={() => {
            void load(filters);
            void totals.reload();
            router.refresh();
          }}
        />
      </div>

      <div className="flex flex-col gap-3">
        <Input type="search" icon="search" pill aria-label="Search by file name" placeholder="Search by file name" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            label="Usage"
            value={filters.usage}
            onChange={(usage) => set({ usage })}
            options={[
              { value: "all", label: "All" },
              { value: "used", label: "In use" },
              { value: "unused", label: "Unused" },
              ...(brokenCount ? [{ value: "broken" as const, label: "Broken", count: brokenCount }] : []),
            ]}
          />
          <Select pill aria-label="Kind" value={filters.kind} onChange={(e) => set({ kind: e.target.value as Filters["kind"] })} options={KINDS} />
          <Select
            pill
            aria-label="Location"
            value={filters.bucket}
            onChange={(e) => set({ bucket: e.target.value as Filters["bucket"] })}
            options={[
              { value: "", label: "All locations" },
              { value: "public", label: "Public media" },
              { value: "private", label: "Private downloads" },
            ]}
          />
          <SegmentedControl
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: "grid", label: "Grid", icon: "overview" },
              { value: "list", label: "List", icon: "menu" },
            ]}
            className="ml-auto"
          />
        </div>
      </div>

      {error && <ErrorNote error={error} onRetry={() => load(filters)} />}

      {loading !== "first" && !error && assets.length === 0 ? (
        <Panel>
          <EmptyState
            icon={filtered ? "search" : "files"}
            title={filtered ? "No matches" : "No files yet"}
            line={filtered ? "Nothing fits this search and these filters." : "Upload from a cut, a download or a client and it appears here."}
            action={
              filtered ? (
                <Button variant="secondary" onClick={() => setFilters(NO_FILTERS)}>
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        </Panel>
      ) : view === "grid" ? (
        <ul data-view="grid" aria-busy={loading !== null} className={cx("m-0 grid list-none grid-cols-2 gap-4 overflow-x-clip p-0 md:grid-cols-3 xl:grid-cols-4", loading === "first" && "opacity-50")}>
          {assets.map((asset) => (
            <li key={asset.id} data-asset={asset.originalName} className="ka-panel ka-panel-lift flex min-w-0 flex-col gap-2.5 p-2.5">
              <span className="relative block">
                {thumb(asset, "aspect-[8/5] w-full [&_.object-contain]:py-8")}
                <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-base/75">
                  <Where asset={asset} />
                </span>
                {measure(asset) && (
                  <span className="pointer-events-none absolute bottom-2 right-2 rounded-full bg-base/75 px-2.5 py-0.5 font-mono text-[11px] text-ink">{measure(asset)}</span>
                )}
              </span>
              <span className="truncate px-1 text-[13.5px] font-semibold text-ink" title={asset.originalName}>
                {asset.originalName}
              </span>
              <span className="px-1 font-mono text-[10.5px] uppercase tracking-[.12em] text-mono">
                {formatBytes(asset.sizeBytes)} · <RelativeTime value={asset.createdAt} />
              </span>
              <span className="flex min-h-6 items-center px-1">
                <UsageLine asset={asset} />
              </span>
              {asset.broken && <BrokenNote action={replace(asset)} />}
              <span className="-mb-1 flex justify-end">{actions(asset)}</span>
            </li>
          ))}
          {loading === "more" &&
            Array.from({ length: 4 }, (_, i) => (
              <li key={i} aria-hidden="true">
                <Skeleton className="h-[240px] w-full !rounded-[22px]" />
              </li>
            ))}
        </ul>
      ) : (
        <Panel padded={false} className={cx("!gap-0 px-3 sm:px-5", loading === "first" && "opacity-50")}>
          <ul data-view="list" aria-busy={loading !== null} className="m-0 list-none p-0">
            {assets.map((asset) => (
              <li key={asset.id} data-asset={asset.originalName} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[.07] py-3 first:border-t-0">
                {thumb(asset, "h-14 w-[76px] flex-none")}
                <span className="flex min-w-[140px] flex-1 flex-col gap-1">
                  <span className="truncate text-[14px] font-semibold text-ink">{asset.originalName}</span>
                  <span className="font-mono text-[10.5px] uppercase tracking-[.12em] text-mono">
                    {facts(asset)} · <RelativeTime value={asset.createdAt} />
                  </span>
                  <UsageLine asset={asset} />
                </span>
                <Where asset={asset} />
                {actions(asset)}
                {asset.broken && <BrokenNote className="basis-full" action={replace(asset)} />}
              </li>
            ))}
            {loading === "more" &&
              Array.from({ length: 4 }, (_, i) => (
                <li key={i} aria-hidden="true" className="py-3">
                  <Skeleton className="h-14 w-full" />
                </li>
              ))}
          </ul>
        </Panel>
      )}
      {cursor && (
        <Button variant="secondary" className="self-center" loading={loading === "more"} disabled={loading !== null} onClick={() => load(filters, cursor)}>
          Load more
        </Button>
      )}

      <Drawer open={Boolean(open)} onClose={() => setOpenId(null)} label="File details" className="!w-[min(420px,calc(100%-24px))]">
        {open && (
          <div className="flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <span className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">File details</span>
              <IconButton icon="close" label="Close" onClick={() => setOpenId(null)} />
            </div>
            <AssetPreview src={open.url} kind={open.kind} ext={open.ext} purpose={open.purpose} className="aspect-video w-full flex-none rounded-2xl" />
            {open.broken && <BrokenNote action={replace(open)} />}
            <h2 className="m-0 break-all font-anton text-[22px] font-normal uppercase leading-tight text-ink">{open.originalName}</h2>
            <dl className="m-0 text-[13.5px]">
              {[
                ["Size", formatBytes(open.sizeBytes)],
                ["Type", `${open.kind} · ${open.mimeType}`],
                ["Dimensions", open.width && open.height ? `${open.width} × ${open.height}` : null],
                ["Length", open.durationSeconds != null ? measure(open) : null],
                ["Uploaded", formatDateTime(open.createdAt)],
                ["Location", open.bucket === "public" ? "Public media" : "Private downloads"],
              ]
                .filter(([, value]) => value)
                .map(([term, value]) => (
                  <div key={term} className="flex gap-4 border-t border-white/[.07] py-2.5">
                    <dt className="w-24 flex-none text-muted">{term}</dt>
                    <dd className="m-0 min-w-0 break-words text-ink">{value}</dd>
                  </div>
                ))}
            </dl>
            <div className="flex flex-col gap-1">
              <span className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">Used in</span>
              {open.usage.length === 0 ? (
                <p className="m-0 text-[13.5px] text-muted">Nothing uses this file.</p>
              ) : (
                <ul className="m-0 list-none p-0">
                  {open.usage.map((u) => (
                    <li key={`${u.type}-${u.entityId}`}>
                      <Link href={u.adminPath} className="flex min-h-11 items-center justify-between gap-3 border-t border-white/[.07] text-[13.5px]">
                        <span className="truncate">{u.title}</span>
                        <span className="flex-none text-muted">{USAGE_LABEL[u.type]}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {open.url && <CopyButton value={open.url} label="Copy public link" />}
              {!open.broken && (
                <a href={`/api/admin/assets/${open.id}/download`} target="_blank" rel="noopener" className={buttonClass("secondary", "sm")}>
                  <Icon name="downloads" size={15} />
                  Download
                </a>
              )}
              <Button variant="danger" size="sm" icon="trash" disabled={open.usage.length > 0} onClick={() => remove(open)}>
                Delete
              </Button>
            </div>
            {open.usage.length > 0 && <p className="m-0 text-[12.5px] text-muted">It cannot be deleted while {usedIn(open)} uses it.</p>}
          </div>
        )}
      </Drawer>
    </>
  );
}
