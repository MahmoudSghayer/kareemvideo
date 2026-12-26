"use client";

// Ratings and comments left on the cuts, for the owner to approve, hide or delete.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BulkBar, Button, Checkbox, EmptyState, ErrorNote, Icon, ListSkeleton, PageHeader, RelativeTime, Tabs, useConfirm, useToast } from "@/components/admin/ui";
import { api, isApiError } from "@/lib/admin/api";
import { cx } from "@/lib/admin/cx";
import { useResource } from "@/lib/admin/use-resource";
import { applyAction, filterCount, FILTERS, pageCount, pageToShow, reviewsPath, type ReviewAction, type ReviewFilter, type ReviewItem, type ReviewList } from "./model";
import { refreshPendingReviews, setPendingReviews } from "./pending";

const EMPTY: Record<ReviewFilter, { title: string; line: string }> = {
  pending: { title: "Nothing waiting", line: "A comment or a name that needs your approval shows up here." },
  approved: { title: "Nothing approved yet", line: "What visitors can read on your site is listed here." },
  hidden: { title: "Nothing hidden", line: "What you hide is kept here, out of sight of visitors." },
  all: { title: "No ratings yet", line: "When a visitor rates one of your cuts, it shows up here." },
};

const DONE: Record<ReviewAction, string> = { approve: "Approved", hide: "Hidden", delete: "Deleted" };
const LANGS: Record<string, string> = { en: "English", ar: "Arabic" };

function Stars({ rating }: { rating: number }) {
  return (
    <span role="img" aria-label={`${rating} out of 5 stars`} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon key={n} name="star" size={17} className={n <= rating ? "fill-current text-orange-light" : "text-white/25"} />
      ))}
    </span>
  );
}

function Row({ item, selected, onSelect, onAction }: { item: ReviewItem; selected: boolean; onSelect: (on: boolean) => void; onAction: (action: ReviewAction) => void }) {
  const who = item.authorName?.trim() || "Guest";
  const about = `review by ${who} on ${item.cut.title}`;
  return (
    <li data-review tabIndex={-1} className={cx("ka-panel flex min-w-0 gap-2 !rounded-[24px] py-4 pl-2 pr-4 sm:gap-3 sm:pl-4 sm:pr-6", selected && "ka-panel-accent")}>
      <Checkbox checked={selected} onChange={onSelect} label={`Select ${about}`} hideLabel className="flex-none self-start" />
      <div className="flex min-w-0 flex-1 flex-col gap-3 pt-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Stars rating={item.rating} />
          <span dir="auto" className="min-w-0 break-words text-[14.5px] font-semibold text-ink">
            {who}
          </span>
          {item.status !== "pending" && (
            <span className="rounded-full bg-gradient-to-r from-white/[.1] to-teal/[.14] px-3 py-0.5 font-mono text-[11px] uppercase tracking-[.16em] text-body">
              {item.status === "approved" ? "Approved" : "Hidden"}
            </span>
          )}
        </div>
        {item.comment ? (
          <p dir="auto" className="m-0 whitespace-pre-wrap text-[14.5px] leading-relaxed text-body [overflow-wrap:anywhere]">
            {item.comment}
          </p>
        ) : (
          <p className="m-0 text-[13.5px] text-mono">No comment, only the stars.</p>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
          <Link href={`/admin/portfolio/${item.cut.id}`} className="inline-flex min-h-9 min-w-0 items-center gap-2 hover:text-ink">
            <Icon name="portfolio" size={14} />
            <span dir="auto" className="[overflow-wrap:anywhere]">
              {item.cut.title}
            </span>
          </Link>
          <RelativeTime value={item.createdAt} />
          {item.lang && <span>{LANGS[item.lang] ?? item.lang}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {item.status !== "approved" && (
            <Button variant="secondary" size="sm" icon="check" aria-label={`Approve ${about}`} onClick={() => onAction("approve")}>
              Approve
            </Button>
          )}
          {item.status !== "hidden" && (
            <Button variant="ghost" size="sm" aria-label={`Hide ${about}`} onClick={() => onAction("hide")}>
              Hide
            </Button>
          )}
          <Button variant="danger" size="sm" icon="trash" aria-label={`Delete ${about}`} onClick={() => onAction("delete")}>
            Delete
          </Button>
        </div>
      </div>
    </li>
  );
}

function List({
  filter,
  page,
  cut,
  onPage,
  onCounts,
}: {
  filter: ReviewFilter;
  page: number;
  cut: string | null;
  onPage: (page: number) => void;
  onCounts: (counts: ReviewList["counts"]) => void;
}) {
  const list = useResource<ReviewList>(reviewsPath(filter, page, cut));
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const confirm = useConfirm();
  const toast = useToast();
  const box = useRef<HTMLDivElement>(null);
  const data = list.data;
  // An action outlives the render it started in, and by its end the page may be another.
  const reload = useRef(list.reload);
  reload.current = list.reload;
  // Actions not yet confirmed. The page stays put meanwhile, so a failed one rolls back in place.
  const [busy, setBusy] = useState(0);
  // A selection does not follow the owner to another page.
  useEffect(() => setSelected(new Set()), [page]);

  useEffect(() => {
    if (!data) return;
    onCounts(data.counts);
    // With a cut chosen the counts are of that cut alone.
    if (!cut) setPendingReviews(data.counts.pending);
    // The last rows of the last page are gone: show the page before it.
    if (!busy && pageToShow(page, data) !== page) onPage(pageToShow(page, data));
  }, [data, busy, cut, page, onCounts, onPage]);

  if (!data) {
    return list.error ? <ErrorNote error={list.error} onRetry={list.reload} /> : <ListSkeleton rows={3} label="Loading reviews" />;
  }

  const act = async (ids: string[], action: ReviewAction) => {
    if (action === "delete") {
      const sure = await confirm({
        title: ids.length === 1 ? "Delete this review?" : `Delete ${ids.length} reviews?`,
        body: "The stars and the comment are removed for good. This cannot be undone.",
        confirmLabel: "Delete",
        tone: "danger",
      });
      if (!sure) return;
    }
    const before = data;
    const at = before.items.findIndex((item) => ids.includes(item.id));
    setBusy((n) => n + 1);
    list.mutate((now) => applyAction(now, filter, ids, action));
    setSelected((now) => new Set([...now].filter((id) => !ids.includes(id))));
    // The button that was pressed may be gone: focus moves to the row now in its place.
    setTimeout(() => {
      if (document.activeElement !== document.body) return;
      const rows = box.current?.querySelectorAll<HTMLElement>("[data-review]");
      (rows?.[Math.min(Math.max(at, 0), rows.length - 1)] ?? box.current)?.focus();
    });
    try {
      if (ids.length > 1) await api.post("/api/admin/reviews/bulk", { ids, action });
      else if (action === "delete") await api.delete(`/api/admin/reviews/${ids[0]}`);
      else await api.patch(`/api/admin/reviews/${ids[0]}`, { status: action === "approve" ? "approved" : "hidden" });
      toast.success(DONE[action], ids.length > 1 ? `${ids.length} reviews` : undefined);
    } catch (cause) {
      list.mutate(before);
      toast.error("That did not work", isApiError(cause) ? cause.message : "Something went wrong.");
    }
    await reload.current();
    // With a cut chosen the list's counts are not the badge's.
    if (cut) refreshPendingReviews();
    setBusy((n) => n - 1);
  };

  const { items, total, counts } = data;
  const pages = pageCount(data);
  const all = items.length > 0 && items.every((item) => selected.has(item.id));

  return (
    <div ref={box} tabIndex={-1} className="flex min-w-0 flex-col gap-3">
      <h2 className="sr-only">{FILTERS.find((f) => f.id === filter)?.label} reviews</h2>
      {list.error && <ErrorNote error={list.error} onRetry={list.reload} />}
      {items.length === 0 ? (
        // With rows still to come from an earlier page, "nothing here" would not be true.
        total > 0 || (filterCount(counts, filter) > 0 && list.loading) ? (
          <ListSkeleton rows={3} label="Loading reviews" />
        ) : (
          <EmptyState icon="star" {...EMPTY[filter]} />
        )
      ) : (
        <>
          <Checkbox
            checked={all}
            onChange={(on) => setSelected(new Set(on ? items.map((item) => item.id) : []))}
            label="Select all on this page"
            className="self-start pl-2 sm:pl-4"
          />
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {items.map((item) => (
              <Row
                key={item.id}
                item={item}
                selected={selected.has(item.id)}
                onSelect={(on) =>
                  setSelected((now) => {
                    const next = new Set(now);
                    if (on) next.add(item.id);
                    else next.delete(item.id);
                    return next;
                  })
                }
                onAction={(action) => void act([item.id], action)}
              />
            ))}
          </ul>
        </>
      )}
      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-center gap-3">
          <Button variant="secondary" size="sm" icon="arrowLeft" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Newer
          </Button>
          <span className="font-mono text-[12px] text-muted" aria-live="polite">
            Page {page} of {pages}
          </span>
          <Button variant="secondary" size="sm" iconRight="arrowRight" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            Older
          </Button>
        </nav>
      )}
      <BulkBar
        count={selected.size}
        onClear={() => setSelected(new Set())}
        actions={[
          { label: "Approve", tone: "accent", onSelect: () => void act([...selected], "approve") },
          { label: "Hide", onSelect: () => void act([...selected], "hide") },
          { label: "Delete", tone: "danger", onSelect: () => void act([...selected], "delete") },
        ]}
      />
    </div>
  );
}

export function ReviewsScreen({ initialFilter, cut }: { initialFilter: ReviewFilter; cut: string | null }) {
  const [filter, setFilter] = useState(initialFilter);
  const [page, setPage] = useState(1);
  const [counts, setCounts] = useState<ReviewList["counts"] | null>(null);

  const open = (id: string) => {
    setFilter(id as ReviewFilter);
    setPage(1);
    // The address keeps the tab, so a reload or Back returns to it.
    const url = new URL(window.location.href);
    url.searchParams.set("status", id);
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <>
      <PageHeader number="08" eyebrow="Content" title="Reviews" description="The stars and comments visitors leave on your cuts." />
      {cut && (
        <div>
          <Button variant="secondary" size="sm" href="/admin/reviews" iconRight="close">
            One cut only · show all
          </Button>
        </div>
      )}
      <Tabs
        label="Reviews"
        value={filter}
        onChange={open}
        tabs={FILTERS.map(({ id, label }) => ({
          id,
          label: (
            <span className="flex items-center gap-2 whitespace-nowrap">
              {label}
              {counts && <span className="font-mono text-[12px] text-mono">{filterCount(counts, id)}</span>}
            </span>
          ),
          content: id === filter ? <List key={id} filter={id} page={page} cut={cut} onPage={setPage} onCounts={setCounts} /> : null,
        }))}
      />
    </>
  );
}
