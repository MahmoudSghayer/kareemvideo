"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Icon } from "@/components/admin/icons";
import {
  Badge,
  BulkBar,
  Button,
  buttonClass,
  Checkbox,
  Dialog,
  DropdownMenu,
  EmptyState,
  ErrorNote,
  Field,
  IconButton,
  Input,
  ListSkeleton,
  PageHeader,
  Panel,
  RelativeTime,
  SectionLabel,
  SegmentedControl,
  Select,
  SortableList,
  useConfirm,
  useToast,
} from "@/components/admin/ui";
import { api, sessionHasEnded } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { formatBytes } from "@/lib/admin/format";
import { useResource } from "@/lib/admin/use-resource";
import type { BulkResult, CategoryDTO, DownloadDTO } from "@/lib/content/types";
import { errorMessage, warmDownloadPage } from "./common";
import { matchesStatus, statusView, versionLabel, type StatusFilter, derivedTypeLabel } from "./model";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { CoverThumb } from "./TypeChip";
import { useDownloadDetail } from "./useDownloadDetail";

const DELETE_WARNING = "Every version’s files, the cover and the screenshots are deleted from storage. This cannot be undone.";

function RowThumb({ item }: { item: DownloadDTO }) {
  // The row carries no files, so a type taken from the main file has to be asked for.
  const detail = useDownloadDetail(item.id, !item.cover?.url && !item.fileTypeLabel, item.updatedAt);
  const label = item.fileTypeLabel ?? (detail ? derivedTypeLabel(detail) : "FILE");
  return <CoverThumb cover={item.cover} label={label} seed={item.slug} className="h-14 w-[84px] sm:h-[78px] sm:w-[124px]" />;
}

export function DownloadsManager({ initial, categories, initialStatus = "all" }: { initial: DownloadDTO[]; categories: CategoryDTO[]; initialStatus?: "all" | "no_files" }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  // Stable identity: the hook adopts `initialData` whenever it changes.
  const seed = useMemo(() => ({ downloads: initial }), [initial]);
  const list = useResource<{ downloads: DownloadDTO[] }>("/api/admin/downloads", { initialData: seed });
  const items = list.data?.downloads ?? [];
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>(initialStatus);
  const [category, setCategory] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState("");

  const needle = query.trim().toLowerCase();
  const shown = items.filter(
    (d) =>
      matchesStatus(d, status) &&
      (category === "all" || (category === "none" ? !d.categoryId : d.categoryId === category)) &&
      (!needle || [d.title, d.slug, d.summary ?? ""].some((t) => t.toLowerCase().includes(needle))),
  );
  const filtered = shown.length !== items.length || Boolean(needle) || status !== "all" || category !== "all";
  const chosen = selected.filter((id) => shown.some((d) => d.id === id));
  const live = items.filter((d) => d.publicState === "live").length;
  const broken = items.filter((d) => d.publicState === "no_files").length;

  const setItems = (change: (list: DownloadDTO[]) => DownloadDTO[]) =>
    list.mutate((data) => ({ downloads: change(data.downloads) }));

  /** Shows the change at once; the server's list replaces it, or puts it back. */
  const patch = async (item: DownloadDTO, change: { status?: "draft" | "published"; isFeatured?: boolean }, done: string) => {
    setItems((all) => all.map((d) => (d.id === item.id ? { ...d, ...change } : d)));
    try {
      await api.patch(`/api/admin/downloads/${item.id}`, change);
      warmDownloadPage(item.slug);
      toast.success(done, item.title);
    } catch (error) {
      setItems((all) => all.map((d) => (d.id === item.id ? item : d)));
      toast.error("Could not save", errorMessage(error));
    }
    await list.reload();
    if (!sessionHasEnded()) router.refresh();
  };

  const togglePublish = (item: DownloadDTO) =>
    patch(item, { status: item.status === "published" ? "draft" : "published" }, item.status === "published" ? "Unpublished" : "Published");
  const toggleFeature = (item: DownloadDTO) =>
    patch(item, { isFeatured: !item.isFeatured }, item.isFeatured ? "No longer featured" : "Featured");

  const remove = async (item: DownloadDTO) => {
    if (!(await confirm({ title: "Delete download?", body: `“${item.title}” goes away. ${DELETE_WARNING}`, confirmLabel: "Delete", tone: "danger" }))) return;
    setItems((all) => all.filter((d) => d.id !== item.id));
    try {
      await api.delete(`/api/admin/downloads/${item.id}`);
      toast.success("Deleted", item.title);
    } catch (error) {
      toast.error("Could not delete", errorMessage(error));
    }
    await list.reload();
    if (!sessionHasEnded()) router.refresh();
  };

  const bulk = async (action: "publish" | "unpublish" | "delete" | "set-category", categoryId?: string | null) => {
    if (
      action === "delete" &&
      !(await confirm({
        title: `Delete ${chosen.length} download${chosen.length === 1 ? "" : "s"}?`,
        body: DELETE_WARNING,
        confirmLabel: "Delete",
        tone: "danger",
      }))
    )
      return;
    try {
      const result = await api.post<BulkResult>("/api/admin/downloads/bulk", { ids: chosen, action, categoryId });
      const stuck = result.skipped.filter((s) => s.reason === "not_publishable");
      if (result.updated) toast.success(`${result.updated} updated`);
      if (stuck.length) {
        const names = stuck.map((s) => items.find((d) => d.id === s.id)?.title).filter(Boolean).join(", ");
        toast.error(`${stuck.length} not published`, `${names}: the current version needs at least one file.`);
      }
      setSelected(stuck.map((s) => s.id));
    } catch (error) {
      toast.error("Could not finish", errorMessage(error));
    }
    await list.reload();
    if (!sessionHasEnded()) router.refresh();
  };

  const reorder = async (ids: string[]) => {
    await api.post("/api/admin/downloads/reorder", { ids });
    setItems((all) => ids.map((id) => all.find((d) => d.id === id)!));
    router.refresh();
  };

  const newButton = (
    <Button icon="plus" href="/admin/downloads/new">
      New download
    </Button>
  );

  const row = (item: DownloadDTO, handle: React.ReactNode, index: number) => {
    const cat = categories.find((c) => c.id === item.categoryId);
    const view = statusView(item, cat);
    const version = item.currentVersion;
    const on = chosen.includes(item.id);
    const typeLabel = item.fileTypeLabel ?? "FILE";
    const facts = [
      item.fileTypeLabel,
      version ? `${versionLabel(version.version)} · ${version.fileCount} file${version.fileCount === 1 ? "" : "s"} · ${formatBytes(version.totalSizeBytes)}` : "No version yet",
      `${item.downloadCount.toLocaleString("en-GB")} download${item.downloadCount === 1 ? "" : "s"}`,
    ].filter(Boolean);
    const publishLabel = item.status === "published" ? "Unpublish" : "Publish";
    return (
      <div
        data-row={item.id}
        className={cx(
          "flex items-center gap-2 border-t border-white/[.07] py-3.5 pl-2 pr-2 transition-colors sm:gap-3 sm:pl-4 sm:pr-4",
          on && "bg-gradient-to-r from-orange/[.12] via-orange/[.04] to-transparent",
        )}
      >
        <Checkbox
          hideLabel
          label={`Select ${item.title}`}
          checked={on}
          onChange={(v) => setSelected((s) => (v ? [...s, item.id] : s.filter((id) => id !== item.id)))}
          className="max-lg:hidden"
        />
        <span className="flex-none">{handle}</span>
        <span className="hidden w-6 flex-none font-mono text-[11px] text-mono xl:block">{String(index + 1).padStart(2, "0")}</span>
        <Link href={`/admin/downloads/${item.id}`} tabIndex={-1} aria-hidden="true" className="flex-none">
          <RowThumb item={item} />
        </Link>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Link href={`/admin/downloads/${item.id}`} className="w-fit max-w-full break-words font-anton text-[19px] uppercase leading-tight tracking-[.01em] text-ink hover:text-orange-light max-lg:-my-2.5 max-lg:py-2.5 lg:truncate lg:text-[22px]">
            {/* Clamped inside the link: on the link itself a third line would show in its padding. */}
            <span className="max-lg:line-clamp-2">{item.title}</span>
          </Link>
          {item.cover?.broken && (
            <BrokenNote
              name={item.cover.originalName}
              action={<Button variant="secondary" size="sm" icon="upload" href={`/admin/downloads/${item.id}`}>Replace cover</Button>}
            />
          )}
          {item.summary && <span className="hidden truncate text-[13px] text-body md:block">{item.summary}</span>}
          <span className="font-mono text-[10.5px] uppercase tracking-[.14em] text-mono">{facts.join("  ·  ")}</span>
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={view.tone} dot={view.dot}>
              {view.label}
            </Badge>
            {cat && <span className="rounded-full border border-white/[.12] px-3 py-0.5 text-[12px] text-body">{cat.name}</span>}
            {item.publicState === "no_files" && (
              <Link href={`/admin/downloads/${item.id}#files`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-orange/50 lg:min-h-9 bg-orange/[.14] px-3 text-[12px] font-semibold text-orange-light">
                <Icon name="plus" size={13} />
                Add a file
              </Link>
            )}
          </span>
        </div>
        <span className="hidden w-[76px] flex-none text-right text-[12.5px] text-muted xl:block">
          <RelativeTime value={item.updatedAt} />
        </span>
        <div className="hidden flex-none items-center gap-0.5 lg:flex">
          <IconButton icon={item.status === "published" ? "eye" : "eyeOff"} label={`${publishLabel} ${item.title}`} onClick={() => togglePublish(item)} />
          <IconButton
            icon="star"
            tone={item.isFeatured ? "accent" : "default"}
            label={item.isFeatured ? `Stop featuring ${item.title}` : `Feature ${item.title}`}
            aria-pressed={item.isFeatured}
            onClick={() => toggleFeature(item)}
          />
          <IconButton icon="edit" label={`Edit ${item.title}`} href={`/admin/downloads/${item.id}`} />
          <IconButton icon="trash" tone="danger" label={`Delete ${item.title}`} onClick={() => remove(item)} />
        </div>
        <span className="flex-none lg:hidden">
          <DropdownMenu
            label={`Actions for ${item.title}`}
            items={[
              { label: "Edit", icon: "edit", onSelect: () => router.push(`/admin/downloads/${item.id}`) },
              { label: publishLabel, icon: item.status === "published" ? "eyeOff" : "eye", onSelect: () => togglePublish(item) },
              { label: item.isFeatured ? "Stop featuring" : "Feature", icon: "star", onSelect: () => toggleFeature(item) },
              { label: on ? "Deselect" : "Select", icon: "check", onSelect: () => setSelected((s) => (on ? s.filter((id) => id !== item.id) : [...s, item.id])) },
              { label: "Delete", icon: "trash", tone: "danger", onSelect: () => remove(item) },
            ]}
          />
        </span>
      </div>
    );
  };

  return (
    <>
      <PageHeader
        number="03"
        eyebrow={`${items.length} item${items.length === 1 ? "" : "s"} · ${live} live${broken ? ` · ${broken} without files` : ""}`}
        title="Downloads"
        description="The tools, scripts and packs on your Downloads page. Drag to reorder."
        actions={
          <span className="flex gap-2.5 max-lg:hidden">
            {/* A plain link: the router must not prefetch a public page. */}
            <a href="/downloads" target="_blank" rel="noopener noreferrer" className={buttonClass("secondary")}>
              View on site
              <Icon name="external" size={18} />
            </a>
            {newButton}
          </span>
        }
        mobileAction={<IconButton icon="plus" tone="accent" label="New download" href="/admin/downloads/new" />}
      />

      {items.length === 0 ? (
        <Panel>
          <EmptyState icon="downloads" title="Nothing to give away yet" line="Add a tool, a script or a preset pack. It stays a draft until you publish it." action={newButton} />
        </Panel>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <Input type="search" icon="search" pill aria-label="Search downloads" placeholder="Search downloads" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <SegmentedControl
              label="Status"
              value={status}
              onChange={setStatus}
              options={(["all", "published", "draft", "hidden", ...(broken || status === "no_files" ? (["no_files"] as const) : [])] as const).map((value) => ({
                value,
                label: { all: "All", published: "Live", draft: "Drafts", hidden: "Hidden", no_files: "No files yet" }[value],
                count: items.filter((d) => matchesStatus(d, value)).length,
              }))}
            />
            <Select
              pill
              aria-label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              options={[
                { value: "all", label: "All categories" },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
                { value: "none", label: "No category" },
              ]}
            />
          </div>

          <SectionLabel aside={filtered ? `${shown.length} of ${items.length}` : undefined}>
            {filtered ? "Matches · clear the filters to reorder" : "In the order visitors see them"}
          </SectionLabel>

          {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
          {shown.length === 0 ? (
            <Panel>
              <EmptyState
                icon="search"
                title="No matches"
                line="Nothing fits this search and these filters."
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setStatus("all");
                      setCategory("all");
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            </Panel>
          ) : (
            <Panel padded={false} className="!gap-0 overflow-hidden">
              {list.loading && items.length === 0 ? (
                <ListSkeleton />
              ) : (
                <SortableList
                  items={shown}
                  getLabel={(d) => d.title}
                  onReorder={reorder}
                  disabled={filtered}
                  className="[&>li:first-child>div>div]:border-t-0"
                  renderItem={(item, { handle, index }) => row(item, handle, index)}
                />
              )}
            </Panel>
          )}
          <BulkBar
            count={chosen.length}
            onClear={() => setSelected([])}
            actions={[
              { label: "Publish", tone: "accent", onSelect: () => bulk("publish") },
              { label: "Unpublish", onSelect: () => bulk("unpublish") },
              { label: "Move to…", onSelect: () => setMoving(true) },
              { label: "Delete", tone: "danger", onSelect: () => bulk("delete") },
            ]}
          />
        </>
      )}

      <Dialog
        open={moving}
        onClose={() => setMoving(false)}
        size="sm"
        title="Move to category"
        footer={
          <>
            <Button variant="secondary" onClick={() => setMoving(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                setMoving(false);
                void bulk("set-category", target || null);
              }}
            >
              Move {chosen.length}
            </Button>
          </>
        }
      >
        <Field label="Category">
          <Select value={target} onChange={(e) => setTarget(e.target.value)} options={[{ value: "", label: "No category" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
        </Field>
      </Dialog>
    </>
  );
}
