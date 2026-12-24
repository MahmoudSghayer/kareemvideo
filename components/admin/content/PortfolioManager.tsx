"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BulkBar,
  Button,
  DropdownMenu,
  EmptyState,
  Input,
  PageHeader,
  SectionLabel,
  SegmentedControl,
  Select,
  SortableList,
  useConfirm,
  useToast,
  type SortableRenderContext,
} from "@/components/admin/ui";
import { api } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import type { BulkResult, CategoryDTO, PortfolioItemDTO } from "@/lib/content/types";
import { CategoryChoice } from "./CategoryChoice";
import { errorMessage, useCutActions } from "./cut-actions";
import { CutRow, FeaturedCard, type CutRowProps } from "./CutRow";
import { applyOrder, bulkSummary, filterCuts, matchesStatus, plural, type CutFilters, type StatusFilter } from "./model";
import { DropVeil, QuickAddList, usePageDrop, useQuickAdd } from "./QuickAdd";
import { Thumb } from "./Thumb";
import { useRowCover } from "./useRowCover";

/** The public order: featured cuts first, then by position (the order the API returns). */
const publicOrder = (items: PortfolioItemDTO[]) => [...items.filter((i) => i.isFeatured), ...items.filter((i) => !i.isFeatured)];

export function PortfolioManager({
  items: initial,
  categories,
  initialFilters,
}: {
  items: PortfolioItemDTO[];
  categories: CategoryDTO[];
  initialFilters: CutFilters;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState(initial);
  useEffect(() => setItems(initial), [initial]);
  const [filters, setFilters] = useState(initialFilters);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [moving, setMoving] = useState(false);
  const [working, setWorking] = useState(false);

  const actions = useCutActions(setItems);
  const cover = useRowCover(actions.replace);
  const quick = useQuickAdd({
    onCreated: (item) => {
      setItems((list) => [item, ...list]);
      router.refresh();
    },
  });
  const dragging = usePageDrop(quick.add);

  const set = (change: Partial<CutFilters>) => setFilters((current) => ({ ...current, ...change }));
  const ordered = publicOrder(items);
  const shown = filterCuts(ordered, filters);
  const featured = shown.filter((i) => i.isFeatured);
  const rest = shown.filter((i) => !i.isFeatured);
  const filtered = Boolean(filters.q.trim()) || filters.status !== "all" || filters.category !== "all" || filters.missingCover;
  const count = (status: StatusFilter) => items.filter((i) => matchesStatus(i, status)).length;
  const missing = items.filter((i) => !i.hasPreview);
  const picked = shown.filter((i) => selected.has(i.id));

  const statusOptions = [
    { value: "all" as const, label: "All", count: items.length },
    { value: "published" as const, label: "Live", count: count("published") },
    { value: "draft" as const, label: "Drafts", count: count("draft") },
    { value: "hidden" as const, label: "Hidden", count: count("hidden") },
  ];
  const categoryOptions = [
    { value: "all", label: "All categories" },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
    { value: "none", label: "Uncategorised" },
  ];
  // Phones get one row of chips: statuses that matter, then categories.
  const chip = filters.missingCover ? "missing" : filters.status !== "all" ? `status:${filters.status}` : filters.category !== "all" ? `category:${filters.category}` : "all";
  const chips = [
    { value: "all", label: "All", count: items.length },
    ...(missing.length || filters.missingCover ? [{ value: "missing", label: "No preview", count: missing.length }] : []),
    ...statusOptions.slice(2).filter((o) => o.count > 0 || filters.status === o.value).map((o) => ({ ...o, value: `status:${o.value}` })),
    ...categories.map((c) => ({ value: `category:${c.id}`, label: c.name, count: c.itemCount })),
  ];
  const chooseChip = (value: string) => {
    const [kind, key] = value.split(":");
    set({ missingCover: kind === "missing", status: kind === "status" ? (key as StatusFilter) : "all", category: kind === "category" ? key! : "all" });
  };

  const reorder = async (ids: string[]) => {
    const previous = items;
    setItems((list) => applyOrder(list, ids));
    try {
      await api.post("/api/admin/portfolio/reorder", { ids });
      router.refresh();
    } catch (error) {
      setItems(previous);
      throw error;
    }
  };

  const bulk = async (action: string, extra: { categoryId?: string | null } = {}) => {
    const ids = picked.map((i) => i.id);
    if (!ids.length || working) return;
    if (action === "delete") {
      const names = picked.slice(0, 4).map((i) => `“${i.title}”`).join(", ");
      const yes = await confirm({
        title: `Delete ${plural(ids.length, "cut")}?`,
        body: `${names}${ids.length > 4 ? ` and ${ids.length - 4} more` : ""}: their cards, videos or images and preview images are deleted. This cannot be undone.`,
        confirmLabel: "Delete",
        tone: "danger",
      });
      if (!yes) return;
    }
    setWorking(true);
    try {
      const result = await api.post<BulkResult>("/api/admin/portfolio/bulk", { ids, action, ...extra });
      const { items: fresh } = await api.get<{ items: PortfolioItemDTO[] }>("/api/admin/portfolio");
      setItems(fresh);
      // Keeps whatever was ticked while this was on its way.
      setSelected((current) => new Set([...current].filter((id) => !ids.includes(id))));
      router.refresh();
      const summary = bulkSummary(action, result, picked);
      if (result.updated) toast.success(summary);
      else toast.error("Nothing changed", summary);
    } catch (error) {
      toast.error("Could not update the cuts", errorMessage(error));
    }
    setWorking(false);
  };

  const rowProps = (item: PortfolioItemDTO, context: SortableRenderContext): CutRowProps => ({
    item,
    context,
    position: ordered.findIndex((i) => i.id === item.id) + 1,
    category: categories.find((c) => c.id === item.categoryId)?.name ?? null,
    selected: selected.has(item.id),
    onSelect: (on) =>
      setSelected((current) => {
        const next = new Set(current);
        if (on) next.add(item.id);
        else next.delete(item.id);
        return next;
      }),
    uploading: cover.busy[item.id],
    onPickCover: () => cover.pick(item),
    onDropCover: (file) => void cover.set(item, file),
    onTogglePublish: () => void actions.togglePublish(item),
    onToggleFeatured: () => void actions.toggleFeatured(item),
    onDelete: () => void actions.remove(item),
    onEdit: () => router.push(`/admin/portfolio/${item.id}`),
  });

  const needs = rest.filter((i) => !i.hasPreview).length;
  const addMenu = [
    { label: "New cut", icon: "plus" as const, onSelect: () => router.push("/admin/portfolio/new") },
    { label: "Upload files", icon: "upload" as const, onSelect: quick.browse },
  ];

  // The phone's nudge towards a missing preview. It follows the first group of cuts rather than
  // leading it: the loading outline cannot know whether it will be there.
  const nudge = missing[0] && !filtered && (
    <div className="flex items-center gap-3.5 rounded-[26px] bg-gradient-to-r from-orange/[.18] via-orange/[.06] to-teal/[.08] p-2.5 pr-3 lg:hidden">
      <Thumb item={missing[0]} className="h-[54px] w-[54px] rounded-2xl" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[14.5px] font-semibold text-ink">{missing[0].title}</span>
        <span className="text-[13px] text-body">{missing.length > 1 ? `No preview image · ${missing.length - 1} more` : "No preview image yet"}</span>
      </span>
      <Button size="sm" onClick={() => cover.pick(missing[0]!)} loading={cover.busy[missing[0].id] !== undefined}>
        Add image
      </Button>
    </div>
  );

  return (
    <>
      <PageHeader
        number="02"
        eyebrow={
          <>
            <span className="max-lg:hidden">Content · </span>
            {plural(items.length, "cut")} · {count("published")} live
          </>
        }
        title="Featured Cuts"
        description="Everything on the home page’s Featured Cuts section. Drag to reorder."
        actions={
          <Button variant="secondary" size="sm" iconRight="external" href="/#work" target="_blank" className="max-lg:!hidden">
            View on site
          </Button>
        }
        mobileAction={
          <DropdownMenu
            label="Add a cut"
            items={addMenu}
            trigger={
              <button type="button" aria-label="Add a cut" className="flex h-11 w-11 items-center justify-center rounded-full bg-cta text-[22px] leading-none text-[#160B05] shadow-cta">
                +
              </button>
            }
          />
        }
      />

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[200px] flex-1 max-lg:basis-full">
          <Input type="search" icon="search" pill placeholder="Search cuts" aria-label="Search cuts" value={filters.q} onChange={(e) => set({ q: e.target.value })} />
        </div>
        <SegmentedControl label="Status" value={filters.status} onChange={(status) => set({ status })} options={statusOptions} className="max-lg:!hidden" />
        <span className="max-lg:hidden">
          <Select pill aria-label="Category" options={categoryOptions} value={filters.category} onChange={(e) => set({ category: e.target.value })} />
        </span>
        <SegmentedControl label="Filter" value={chip} onChange={chooseChip} options={chips} className="lg:!hidden" />
        {(missing.length > 0 || filters.missingCover) && (
          <button
            type="button"
            aria-pressed={filters.missingCover}
            onClick={() => set({ missingCover: !filters.missingCover })}
            className={cx(
              "h-11 flex-none rounded-full border px-4 text-[13.5px] font-medium transition-colors max-lg:hidden",
              filters.missingCover ? "border-transparent bg-orange text-[#160B05]" : "border-orange-light/40 bg-orange/[.1] text-orange-light hover:bg-orange/20",
            )}
          >
            No preview <span className="font-mono text-[11px] opacity-70">{missing.length}</span>
          </button>
        )}
        <span className="flex gap-px max-lg:hidden">
          <Button icon="plus" href="/admin/portfolio/new" className="!rounded-r-none">
            New cut
          </Button>
          <DropdownMenu
            label="More ways to add"
            items={addMenu}
            trigger={
              <Button aria-label="More ways to add" className="!rounded-l-none !px-3.5">
                <span aria-hidden="true">▾</span>
              </Button>
            }
          />
        </span>
      </div>

      <input {...quick.inputProps} />
      <input {...cover.inputProps} />
      <QuickAddList quick={quick} />
      <DropVeil show={dragging} title="Drop to add cuts" line="Each file becomes a draft cut. A picture dropped on a cut without one becomes its preview." />

      {items.length === 0 ? (
        <div className="ka-panel">
          <EmptyState
            icon="portfolio"
            title="No cuts yet"
            line="Drop videos or images anywhere on this page, or start one by hand."
            action={
              <span className="flex flex-wrap justify-center gap-2.5">
                <Button icon="upload" onClick={quick.browse}>
                  Upload files
                </Button>
                <Button variant="secondary" icon="plus" href="/admin/portfolio/new">
                  New cut
                </Button>
              </span>
            }
          />
        </div>
      ) : shown.length === 0 ? (
        <div className="ka-panel">
          <EmptyState
            icon="search"
            title="Nothing matches"
            line="No cut fits these filters."
            action={
              <Button variant="secondary" onClick={() => setFilters({ q: "", status: "all", category: "all", missingCover: false })}>
                Clear filters
              </Button>
            }
          />
        </div>
      ) : (
        <>
          {filtered && shown.length > 1 && <p className="m-0 -mb-3 text-[13px] text-mono">Filtered view: dragging changes the order among the cuts shown.</p>}

          {featured.length > 0 && (
            <section aria-label="Featured cuts" className="flex flex-col gap-3.5">
              <SectionLabel className="max-lg:hidden">Featured — shown first, full width</SectionLabel>
              <SortableList
                items={featured}
                getLabel={(i) => i.title}
                onReorder={reorder}
                className="flex flex-col gap-3"
                renderItem={(item, context) => <FeaturedCard {...rowProps(item, context)} movable={featured.length > 1} />}
              />
            </section>
          )}

          {featured.length > 0 && nudge}

          {rest.length > 0 && (
            <section aria-label="Other cuts" className="flex flex-col gap-3.5">
              <SectionLabel
                className="max-lg:hidden"
                aside={needs ? `${plural(rest.length, "cut")} · ${needs} ${needs === 1 ? "needs" : "need"} a preview image` : plural(rest.length, "cut")}
              >
                Then, in this order
              </SectionLabel>
              <div className="ka-panel !gap-0 overflow-hidden max-lg:-mx-2 max-lg:!border-0 max-lg:![background:none] max-lg:!shadow-none">
                <SortableList
                  items={rest}
                  getLabel={(i) => i.title}
                  onReorder={reorder}
                  itemClassName="first:[&>div>div]:border-t-0"
                  renderItem={(item, context) => <CutRow {...rowProps(item, context)} />}
                />
              </div>
            </section>
          )}

          {featured.length === 0 && nudge}
        </>
      )}

      <BulkBar
        count={picked.length}
        onClear={() => setSelected(new Set())}
        actions={[
          { label: "Publish", tone: "accent", disabled: working, onSelect: () => void bulk("publish") },
          { label: "Unpublish", disabled: working, onSelect: () => void bulk("unpublish") },
          { label: "Move to…", disabled: working, onSelect: () => setMoving(true) },
          { label: "Feature", disabled: working, onSelect: () => void bulk("feature") },
          { label: "Unfeature", disabled: working, onSelect: () => void bulk("unfeature") },
          { label: "Delete", tone: "danger", disabled: working, onSelect: () => void bulk("delete") },
        ]}
      />
      <CategoryChoice
        open={moving}
        categories={categories}
        count={picked.length}
        onClose={() => setMoving(false)}
        onChoose={(categoryId) => {
          setMoving(false);
          void bulk("set-category", { categoryId });
        }}
      />
    </>
  );
}
