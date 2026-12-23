"use client";

// The Videos and Images screens: the same cuts, seen by their files.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Button,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  PageHeader,
  SegmentedControl,
  Select,
  UploadField,
  useSessionUploads,
  useToast,
} from "@/components/admin/ui";
import { api } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { formatBytes, formatDuration } from "@/lib/admin/format";
import type { AssetDTO } from "@/lib/admin/upload";
import type { CategoryDTO, PortfolioItemDTO } from "@/lib/content/types";
import { errorMessage, useCutActions } from "./cut-actions";
import { deleteAssetQuietly } from "./cover";
import { filterCuts, plural, type CutFilters, type StatusFilter } from "./model";
import { PreviewPicker } from "./PreviewPicker";
import { DropVeil, QuickAddList, usePageDrop, useQuickAdd } from "./QuickAdd";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { StateBadge } from "@/components/admin/ui/StateBadge";
import { Thumb } from "./Thumb";

type Kind = "video" | "image";

function facts(item: PortfolioItemDTO): string {
  const media = item.media;
  if (!media) return "No file yet";
  return [
    media.durationSeconds != null && item.mediaType === "video" ? formatDuration(media.durationSeconds) : null,
    media.width && media.height ? `${media.width} × ${media.height}` : null,
    formatBytes(media.sizeBytes),
  ]
    .filter(Boolean)
    .join(" · ");
}

function ReplaceDialog({ item, onClose, onSaved }: { item: PortfolioItemDTO; onClose: () => void; onSaved: (item: PortfolioItemDTO) => void }) {
  const uploads = useSessionUploads();
  const toast = useToast();
  const [file, setFile] = useState<AssetDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const kind = item.mediaType as Kind;

  useEffect(
    () => () => {
      void uploads.discardAll();
    },
    [uploads],
  );

  const save = async () => {
    if (!file) return;
    setSaving(true);
    try {
      const { item: saved } = await api.patch<{ item: PortfolioItemDTO }>(`/api/admin/portfolio/${item.id}`, { mediaAssetId: file.id });
      uploads.release(file.id);
      onSaved(saved);
      toast.success("File replaced", item.title);
      onClose();
    } catch (error) {
      toast.error("Could not replace the file", errorMessage(error));
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Replace ${kind}`}
      description={`Upload the new ${kind} for “${item.title}”. The old file is deleted when you save.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={!file || busy} loading={saving}>
            Save new file
          </Button>
        </>
      }
    >
      <p className="m-0 font-mono text-[11px] uppercase tracking-[.14em] text-mono">Now: {facts(item)}</p>
      <UploadField label={`New ${kind}`} purpose={`portfolio-${kind}`} value={file} onChange={setFile} uploads={uploads} onBusyChange={setBusy} />
    </Dialog>
  );
}

function CoverDialog({ item, onClose, onSaved }: { item: PortfolioItemDTO; onClose: () => void; onSaved: (item: PortfolioItemDTO) => void }) {
  const toast = useToast();
  const attach = async (coverAssetId: string | null) => {
    try {
      const { item: saved } = await api.patch<{ item: PortfolioItemDTO }>(`/api/admin/portfolio/${item.id}`, { coverAssetId });
      onSaved(saved);
      toast.success(coverAssetId ? "Preview image saved" : "Preview image removed", item.title);
    } catch (error) {
      if (coverAssetId) void deleteAssetQuietly(coverAssetId);
      toast.error("Could not save the preview image", errorMessage(error));
    }
  };
  return (
    <Dialog open onClose={onClose} size="lg" title="Preview image" description={`What visitors see first for “${item.title}”. Changes are saved at once.`}>
      <PreviewPicker
        title={item.title}
        mediaType={item.mediaType}
        palette={item.palette}
        cover={item.cover}
        media={item.media}
        onPicked={(asset) => attach(asset.id)}
        onRemove={() => attach(null)}
      />
    </Dialog>
  );
}

export function MediaLibrary({
  kind,
  items: initial,
  categories,
  openUpload = false,
}: {
  kind: Kind;
  items: PortfolioItemDTO[];
  categories: CategoryDTO[];
  openUpload?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState(initial);
  useEffect(() => setItems(initial), [initial]);
  const [filters, setFilters] = useState<CutFilters>({ q: "", status: "all", category: "all", missingCover: false });
  const [replacing, setReplacing] = useState<string | null>(null);
  const [covering, setCovering] = useState<string | null>(null);
  const [prompt, setPrompt] = useState(openUpload);
  const actions = useCutActions(setItems);
  const quick = useQuickAdd({
    only: kind,
    onCreated: (item) => {
      setItems((list) => [item, ...list]);
      router.refresh();
    },
  });
  const dragging = usePageDrop(quick.add);

  useEffect(() => {
    if (openUpload) router.replace(window.location.pathname, { scroll: false });
  }, [openUpload, router]);

  const set = (change: Partial<CutFilters>) => setFilters((current) => ({ ...current, ...change }));
  const mine = items.filter((i) => i.mediaType === kind).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = filterCuts(mine, filters);
  const bytes = mine.reduce((sum, i) => sum + (i.media?.sizeBytes ?? 0), 0);
  const missing = mine.filter((i) => !i.hasPreview).length;
  const noun = plural(mine.length, kind);
  const upload = kind === "video" ? "Upload videos" : "Upload images";
  const replaceItem = items.find((i) => i.id === replacing);
  const coverItem = items.find((i) => i.id === covering);
  const count = (status: StatusFilter) => filterCuts(mine, { q: "", status, category: "all", missingCover: false }).length;

  return (
    <>
      <PageHeader
        number="02"
        eyebrow={
          <>
            <span className="max-lg:hidden">Content · </span>
            {noun} · {formatBytes(bytes)}
          </>
        }
        title={kind === "video" ? "Videos" : "Images"}
        description={`Every ${kind} used in Featured Cuts. Adding one here creates a draft cut.`}
        actions={
          <Button icon="upload" onClick={quick.browse} className="max-lg:!w-full">
            {upload}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[200px] flex-1 max-lg:basis-full">
          <Input type="search" icon="search" pill placeholder={`Search ${kind}s`} aria-label={`Search ${kind}s`} value={filters.q} onChange={(e) => set({ q: e.target.value })} />
        </div>
        <SegmentedControl
          label="Status"
          value={filters.status}
          onChange={(status) => set({ status })}
          options={[
            { value: "all", label: "All", count: mine.length },
            { value: "published", label: "Published", count: count("published") },
            { value: "draft", label: "Drafts", count: count("draft") },
            { value: "hidden", label: "Hidden", count: count("hidden") },
          ]}
        />
        <Select
          pill
          aria-label="Category"
          value={filters.category}
          onChange={(e) => set({ category: e.target.value })}
          options={[{ value: "all", label: "All categories" }, ...categories.map((c) => ({ value: c.id, label: c.name })), { value: "none", label: "Uncategorised" }]}
        />
        {(missing > 0 || filters.missingCover) && (
          <button
            type="button"
            aria-pressed={filters.missingCover}
            onClick={() => set({ missingCover: !filters.missingCover })}
            className={cx(
              "h-11 rounded-full border px-4 text-[13.5px] font-medium",
              filters.missingCover ? "border-transparent bg-orange text-[#160B05]" : "border-orange-light/40 bg-orange/[.1] text-orange-light hover:bg-orange/20",
            )}
          >
            No preview <span className="font-mono text-[11px] opacity-70">{missing}</span>
          </button>
        )}
      </div>

      <input {...quick.inputProps} />
      <QuickAddList quick={quick} />
      <DropVeil show={dragging} title={`Drop to add ${kind}s`} />

      {shown.length === 0 ? (
        <div className="ka-panel">
          {mine.length === 0 ? (
            <EmptyState
              icon={kind === "video" ? "videos" : "images"}
              title={`No ${kind}s yet`}
              line={`Drop ${kind}s anywhere on this page. Each one becomes a draft cut.`}
              action={
                <Button icon="upload" onClick={quick.browse}>
                  {upload}
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="search"
              title="Nothing matches"
              line={`No ${kind} fits these filters.`}
              action={
                <Button variant="secondary" onClick={() => setFilters({ q: "", status: "all", category: "all", missingCover: false })}>
                  Clear filters
                </Button>
              }
            />
          )}
        </div>
      ) : (
        <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((item) => {
            const live = item.status === "published";
            return (
              <li key={item.id} className="ka-panel ka-panel-lift flex min-w-0 flex-col gap-3 p-3">
                <div className="relative">
                  <button type="button" onClick={() => router.push(`/admin/portfolio/${item.id}`)} aria-label={`Open ${item.title}`} className="block w-full rounded-2xl">
                    <Thumb item={item} badge={false} className="aspect-video w-full rounded-2xl" />
                  </button>
                  <span className="absolute left-2.5 top-2.5 flex gap-1.5 rounded-full bg-[#08090C]/75 backdrop-blur">
                    <StateBadge state={item.publicState} />
                  </span>
                  {!item.hasPreview && (
                    <button
                      type="button"
                      onClick={() => setCovering(item.id)}
                      className="absolute bottom-2.5 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center whitespace-nowrap rounded-full border border-orange-light/50 bg-[#08090C]/80 px-4 text-[12.5px] font-semibold text-orange-light lg:min-h-8"
                    >
                      No preview · add one
                    </button>
                  )}
                </div>
                <div className="flex min-w-0 flex-col gap-1.5 px-1.5">
                  <span className="truncate font-anton text-[21px] uppercase leading-tight text-ink">{item.title}</span>
                  <span className="truncate font-mono text-[11px] uppercase tracking-[.14em] text-mono">{facts(item)}</span>
                </div>
                {item.media?.broken && (
                  <BrokenNote action={<Button variant="secondary" size="sm" icon="refresh" onClick={() => setReplacing(item.id)}>Replace file</Button>} />
                )}
                {item.cover?.broken && (
                  <BrokenNote name={item.cover.originalName} action={<Button variant="secondary" size="sm" icon="imagePlus" onClick={() => setCovering(item.id)}>Replace image</Button>} />
                )}
                <div className="flex items-center justify-between border-t border-white/[.07] pt-2">
                  <IconButton icon="edit" label={`Edit ${item.title}`} href={`/admin/portfolio/${item.id}`} />
                  <IconButton icon="refresh" label={`Replace the file of ${item.title}`} onClick={() => setReplacing(item.id)} />
                  <IconButton icon="imagePlus" label={`Set the preview image of ${item.title}`} onClick={() => setCovering(item.id)} />
                  <IconButton icon={live ? "eye" : "eyeOff"} label={`${live ? "Unpublish" : "Publish"} ${item.title}`} onClick={() => void actions.togglePublish(item)} />
                  <IconButton icon="trash" tone="danger" label={`Delete ${item.title}`} onClick={() => void actions.remove(item)} />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {replaceItem && (
        <ReplaceDialog item={replaceItem} onClose={() => setReplacing(null)} onSaved={actions.replace} />
      )}
      {coverItem && <CoverDialog item={coverItem} onClose={() => setCovering(null)} onSaved={actions.replace} />}
      <Dialog
        open={prompt}
        onClose={() => setPrompt(false)}
        size="sm"
        title={upload}
        description={`Each ${kind} you choose becomes a draft cut.`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPrompt(false)}>
              Not now
            </Button>
            <Button
              icon="upload"
              data-autofocus=""
              onClick={() => {
                setPrompt(false);
                quick.browse();
              }}
            >
              Choose files
            </Button>
          </>
        }
      />
    </>
  );
}
