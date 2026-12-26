"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Button,
  Checkbox,
  Dialog,
  EmptyState,
  Icon,
  IconButton,
  Input,
  PageHeader,
  SegmentedControl,
  SortableList,
  Switch,
  useConfirm,
  useToast,
  type SortableRenderContext,
} from "@/components/admin/ui";
import { api } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import type { CategoryDTO, CategoryScope, DownloadDTO, PaletteKey, PortfolioItemDTO, PublicState } from "@/lib/content/types";
import { CategoryDialog } from "./CategoryDialog";
import { categoryItems } from "./category-items";
import { errorMessage } from "./cut-actions";
import { applyOrder, paletteBackground, plural } from "./model";
import { StateBadge } from "@/components/admin/ui/StateBadge";

export interface CategoryItem {
  id: string;
  scope: CategoryScope;
  title: string;
  categoryId: string | null;
  state: PublicState;
  image: string | null;
  palette: PaletteKey | null;
}

const SCOPES = {
  portfolio: { word: "cut", add: "Add cuts…", api: "/api/admin/portfolio/bulk" },
  download: { word: "download", add: "Add downloads…", api: "/api/admin/downloads/bulk" },
} as const;

function ItemThumb({ item }: { item: CategoryItem }) {
  return (
    <span
      className="relative flex h-11 w-[68px] flex-none items-center justify-center overflow-hidden rounded-xl text-orange-light"
      style={{ background: item.palette ? paletteBackground(item.palette) : "linear-gradient(140deg,rgba(255,106,44,.22),rgba(51,207,214,.16))" }}
    >
      {item.image ? <img src={item.image} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" /> : <Icon name={item.scope === "portfolio" ? "imagePlus" : "downloads"} size={16} />}
    </span>
  );
}

function AddItems({
  category,
  others,
  names,
  onClose,
  onAdd,
}: {
  category: CategoryDTO;
  others: CategoryItem[];
  names: Map<string, string>;
  onClose: () => void;
  onAdd: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const scope = SCOPES[category.scope];
  const shown = others.filter((i) => i.title.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <Dialog
      open
      onClose={onClose}
      title={`Add ${scope.word}s`}
      description={`Choose what belongs in “${category.name}”. An item has one category, so it moves here.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onAdd([...chosen])} disabled={chosen.size === 0}>
            {chosen.size ? `Add ${plural(chosen.size, scope.word)}` : "Add"}
          </Button>
        </>
      }
    >
      {others.length === 0 ? (
        <p className="m-0 text-[14px] text-muted">Every {scope.word} is already in this category.</p>
      ) : (
        <>
          <Input type="search" icon="search" pill placeholder={`Search ${scope.word}s`} aria-label={`Search ${scope.word}s`} value={q} onChange={(e) => setQ(e.target.value)} />
          <ul className="m-0 flex max-h-[40dvh] list-none flex-col gap-1 overflow-y-auto p-0">
            {shown.map((item) => (
              <li key={item.id} className="flex items-center gap-3 rounded-2xl p-2 hover:bg-white/[.04]">
                <Checkbox
                  hideLabel
                  label={item.title}
                  checked={chosen.has(item.id)}
                  onChange={(on) =>
                    setChosen((current) => {
                      const next = new Set(current);
                      if (on) next.add(item.id);
                      else next.delete(item.id);
                      return next;
                    })
                  }
                />
                <ItemThumb item={item} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-semibold text-ink">{item.title}</span>
                  <span className="truncate text-[12px] text-mono">{item.categoryId ? names.get(item.categoryId) : "Uncategorised"}</span>
                </span>
              </li>
            ))}
            {shown.length === 0 && <li className="p-3 text-[14px] text-muted">Nothing matches.</li>}
          </ul>
        </>
      )}
    </Dialog>
  );
}

export function CategoriesScreen({ categories: initialCategories, items: initialItems }: { categories: CategoryDTO[]; items: CategoryItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [categories, setCategories] = useState(initialCategories);
  const [items, setItems] = useState(initialItems);
  useEffect(() => setCategories(initialCategories), [initialCategories]);
  useEffect(() => setItems(initialItems), [initialItems]);
  // Counts, loose items and publication states all move with a write; only the newest answer counts.
  const latest = useRef(0);
  const reload = async () => {
    const mine = ++latest.current;
    try {
      const [c, cuts, downloads] = await Promise.all([
        api.get<{ categories: CategoryDTO[] }>("/api/admin/categories"),
        api.get<{ items: PortfolioItemDTO[] }>("/api/admin/portfolio"),
        api.get<{ downloads: DownloadDTO[] }>("/api/admin/downloads"),
      ]);
      if (mine !== latest.current) return;
      setCategories(c.categories);
      setItems(categoryItems(cuts.items, downloads.downloads));
    } catch {
      // The write itself succeeded; the screen keeps its own optimistic copy.
    }
  };
  const [scope, setScope] = useState<CategoryScope>("portfolio");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<CategoryDTO | "new" | null>(null);
  const [adding, setAdding] = useState<CategoryDTO | null>(null);

  const mine = categories.filter((c) => c.scope === scope);
  const { word, add, api: bulkPath } = SCOPES[scope];
  const loose = items.filter((i) => i.scope === scope && !i.categoryId).length;
  const names = new Map(categories.map((c) => [c.id, c.name]));

  const reorder = async (ids: string[]) => {
    const previous = categories;
    setCategories((list) => applyOrder(list, ids));
    try {
      await api.post("/api/admin/categories/reorder", { scope, ids });
      router.refresh();
    } catch (error) {
      setCategories(previous);
      throw error;
    }
  };

  const setVisible = async (category: CategoryDTO, isVisible: boolean) => {
    if (!isVisible && category.publishedCount > 0) {
      const yes = await confirm({
        title: `Hide “${category.name}”?`,
        body: `${plural(category.publishedCount, `published ${SCOPES[category.scope].word}`)} will disappear from the site until you show it again.`,
        confirmLabel: "Hide",
        tone: "danger",
      });
      if (!yes) return;
    }
    const apply = (value: boolean) => setCategories((list) => list.map((c) => (c.id === category.id ? { ...c, isVisible: value } : c)));
    apply(isVisible);
    try {
      await api.patch(`/api/admin/categories/${category.id}`, { isVisible });
      void reload();
      router.refresh();
      toast.success(isVisible ? "Shown on the site" : "Hidden from the site", category.name);
    } catch (error) {
      apply(!isVisible);
      toast.error("Could not save that", errorMessage(error));
    }
  };

  const remove = async (category: CategoryDTO) => {
    const noun = SCOPES[category.scope].word;
    const count = category.itemCount;
    let body = `It has no ${noun}s. This cannot be undone.`;
    if (count) body = `${plural(count, noun)} will stay, without a category.`;
    if (!category.isVisible && category.publishedCount) {
      body += ` Because this category is hidden, ${plural(category.publishedCount, `published ${noun}`)} will become ${category.publishedCount === 1 ? "a draft" : "drafts"}, so nothing reappears on the site by accident.`;
    }
    if (!(await confirm({ title: `Delete “${category.name}”?`, body, confirmLabel: "Delete", tone: "danger" }))) return;
    try {
      const result = await api.delete<{ affectedItems: number; unpublishedItems: number }>(`/api/admin/categories/${category.id}`);
      setCategories((list) => list.filter((c) => c.id !== category.id));
      void reload();
      router.refresh();
      const parts = [
        result.affectedItems ? `${plural(result.affectedItems, noun)} now uncategorised` : null,
        result.unpublishedItems ? `${result.unpublishedItems} moved to drafts` : null,
      ].filter(Boolean);
      toast.success("Category deleted", parts.join(" · ") || category.name);
    } catch (error) {
      toast.error("Could not delete the category", errorMessage(error));
    }
  };

  const assign = async (ids: string[], categoryId: string | null) => {
    const previous = items;
    setItems((list) => list.map((i) => (ids.includes(i.id) ? { ...i, categoryId } : i)));
    try {
      const result = await api.post<{ updated: number; skipped: unknown[] }>(bulkPath, { ids, action: "set-category", categoryId });
      void reload();
      router.refresh();
      const skipped = result.skipped.length ? ` · ${result.skipped.length} skipped — no longer there` : "";
      toast.success(categoryId ? `${plural(result.updated, word)} added${skipped}` : `${plural(result.updated, word)} removed from the category${skipped}`);
    } catch (error) {
      setItems(previous);
      toast.error("Could not move that", errorMessage(error));
    }
  };

  const row = (category: CategoryDTO, { handle }: SortableRenderContext) => {
    const inside = items.filter((i) => i.categoryId === category.id);
    const live = inside.filter((i) => i.state !== "draft").length;
    const expanded = open === category.id;
    return (
      <div className={cx("ka-panel relative flex flex-col overflow-hidden", !category.isVisible && "opacity-80")}>
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(45%_120%_at_0%_0%,rgba(255,106,44,.1),transparent_70%)]" />
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2 p-4 pl-2 lg:pl-3 lg:pr-5">
          {handle}
          <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : category.id)} className="flex min-h-11 min-w-0 flex-1 basis-[200px] items-center gap-3 text-left">
            <span className="flex min-w-0 flex-col gap-1.5">
              <span className="flex flex-wrap items-baseline gap-x-3">
                <span className="break-words font-anton text-[24px] uppercase leading-none text-ink">{category.name}</span>
                {category.nameAr && (
                  <span dir="rtl" lang="ar" className="text-[15px] text-muted">
                    {category.nameAr}
                  </span>
                )}
              </span>
              {category.description && <span className="break-words text-[13.5px] text-body">{category.description}</span>}
              <span className="font-mono text-[11px] uppercase tracking-[.16em] text-mono">
                {plural(inside.length, word)} · {live} published
              </span>
            </span>
            <Icon name="chevronDown" className={cx("ml-auto text-muted transition-transform", expanded && "rotate-180")} />
          </button>
          <span className="ml-auto flex items-center gap-3">
            <Switch checked={category.isVisible} onChange={(on) => void setVisible(category, on)} label={<span className="text-[13px] font-medium text-muted">Shown on site</span>} />
            <IconButton icon="edit" label={`Edit ${category.name}`} onClick={() => setEditing(category)} />
            <IconButton icon="trash" tone="danger" label={`Delete ${category.name}`} onClick={() => void remove(category)} />
          </span>
        </div>
        {expanded && (
          <div className="relative flex flex-col gap-1 border-t border-white/[.07] p-3 lg:px-5">
            {inside.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl p-2 hover:bg-white/[.03]">
                <ItemThumb item={item} />
                <span className="min-w-0 flex-1 basis-[120px] truncate text-[14px] font-semibold text-ink">{item.title}</span>
                <StateBadge state={item.state} />
                <Button variant="ghost" size="sm" onClick={() => void assign([item.id], null)} aria-label={`Remove ${item.title} from ${category.name}`}>
                  Remove from category
                </Button>
              </div>
            ))}
            {inside.length === 0 && <p className="m-0 p-2 text-[14px] text-muted">Nothing here yet.</p>}
            <Button variant="secondary" size="sm" icon="plus" onClick={() => setAdding(category)} className="mt-1 w-fit">
              {add}
            </Button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <PageHeader
        number="04"
        eyebrow={
          <>
            <span className="max-lg:hidden">Content · </span>
            {mine.length} {mine.length === 1 ? "category" : "categories"}
            {loose ? ` · ${loose} uncategorised` : ""}
          </>
        }
        title="Categories"
        description="The groups visitors filter by. Drag to set their order; switch one off to take its items off the site."
        actions={
          <Button icon="plus" onClick={() => setEditing("new")} className="max-lg:!w-full">
            New category
          </Button>
        }
      />
      <SegmentedControl
        label="Which categories"
        value={scope}
        onChange={(next) => {
          setScope(next);
          setOpen(null);
        }}
        options={[
          { value: "portfolio", label: "Featured Cuts", count: categories.filter((c) => c.scope === "portfolio").length },
          { value: "download", label: "Downloads", count: categories.filter((c) => c.scope === "download").length },
        ]}
      />
      {mine.length === 0 ? (
        <div className="ka-panel">
          <EmptyState icon="categories" title="No categories yet" line={`Group your ${word}s so visitors can filter them.`} action={<Button icon="plus" onClick={() => setEditing("new")}>New category</Button>} />
        </div>
      ) : (
        <SortableList key={scope} items={mine} getLabel={(c) => c.name} onReorder={reorder} renderItem={row} className="flex flex-col gap-3" />
      )}

      <CategoryDialog
        open={editing !== null}
        scope={scope}
        category={editing === "new" ? null : editing}
        onClose={() => setEditing(null)}
        onSaved={(saved) => {
          setCategories((list) => (list.some((c) => c.id === saved.id) ? list.map((c) => (c.id === saved.id ? saved : c)) : [...list, saved]));
          setEditing(null);
          router.refresh();
          toast.success("Category saved", saved.name);
        }}
      />
      {adding && (
        <AddItems
          category={adding}
          names={names}
          others={items.filter((i) => i.scope === adding.scope && i.categoryId !== adding.id)}
          onClose={() => setAdding(null)}
          onAdd={(ids) => {
            const id = adding.id;
            setAdding(null);
            void assign(ids, id);
          }}
        />
      )}
    </>
  );
}
