"use client";

import Link from "next/link";
import { AreaChart } from "@/components/admin/charts/AreaChart";
import { Donut } from "@/components/admin/charts/Donut";
import { shortDay } from "@/components/admin/charts/scale";
import { Icon } from "@/components/admin/icons";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { Button } from "@/components/admin/ui/Button";
import { Notice } from "@/components/admin/ui/Composite";
import { RelativeTime } from "@/components/admin/ui/Data";
import { EmptyState } from "@/components/admin/ui/Feedback";
import { PageHeader } from "@/components/admin/ui/PageHeader";
import { Panel, SectionLabel } from "@/components/admin/ui/Panel";
import { AssetPreview } from "@/components/admin/ui/UploadParts";
import { formatBytes, formatDuration } from "@/lib/admin/format";
import type { StatsOverview } from "@/lib/content/types";
import { derivedTypeLabel } from "../downloads/model";
import { CoverThumb } from "../downloads/TypeChip";
import { useDownloadDetail } from "../downloads/useDownloadDetail";
import { storageSlices } from "./model";

function Sprockets() {
  return (
    <div
      aria-hidden="true"
      className="mx-6 h-2 opacity-90"
      style={{ background: "repeating-linear-gradient(90deg, rgba(255,255,255,.09) 0 14px, transparent 14px 29px)" }}
    />
  );
}

function StatStrip({ counts, storage }: { counts: StatsOverview["counts"]; storage: StatsOverview["storage"] }) {
  const published = (total: number, live: number, on: number) => {
    if (total === 0) return "None yet";
    const parts = [on === total ? "All published" : `${on} published · ${total - on} draft${total - on === 1 ? "" : "s"}`];
    if (live < on) parts.push(`${live} live`);
    return parts.join(" · ");
  };
  const tiles = [
    { label: "Cuts", value: counts.portfolioTotal, href: "/admin/portfolio", note: published(counts.portfolioTotal, counts.portfolioLive, counts.portfolioPublished) },
    { label: "Videos", value: counts.videos, href: "/admin/videos", note: "Cuts with a video" },
    { label: "Images", value: counts.images, href: "/admin/images", note: "Cuts with a still" },
    { label: "Downloads", value: counts.downloadsTotal, href: "/admin/downloads", note: published(counts.downloadsTotal, counts.downloadsLive, counts.downloadsPublished) },
    {
      label: "Categories",
      value: counts.portfolioCategories + counts.downloadCategories,
      href: "/admin/categories",
      note: `${counts.portfolioCategories} for cuts · ${counts.downloadCategories} for downloads`,
    },
    {
      label: "Files",
      value: counts.files,
      href: "/admin/files",
      note: `${formatBytes(storage.publicBytes)} public · ${formatBytes(storage.privateBytes)} private`,
    },
  ];
  return (
    <section aria-label="Library totals" className="ka-panel flex flex-col gap-4 overflow-hidden py-4">
      <Sprockets />
      <ul className="m-0 grid list-none grid-cols-2 gap-y-4 p-0 px-2 sm:grid-cols-3 xl:grid-cols-6">
        {tiles.map((tile, i) => (
          <li
            key={tile.label}
            className={`min-w-0 border-white/[.09] ${i % 2 ? "border-l" : ""} ${i % 3 ? "sm:border-l" : "sm:border-l-0"} ${i ? "xl:border-l" : "xl:border-l-0"}`}
          >
            <Link href={tile.href} className="flex h-full flex-col gap-1.5 rounded-2xl px-4 py-1 transition-colors hover:bg-white/[.04] sm:px-5">
              <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">{tile.label}</span>
              <span className="font-anton text-[52px] leading-none text-ink xl:text-[60px]">{tile.value.toLocaleString("en-GB")}</span>
              <span className="text-[12.5px] leading-snug text-muted">{tile.note}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Sprockets />
    </section>
  );
}

function Storage({ storage }: { storage: StatsOverview["storage"] }) {
  const slices = storageSlices(storage.byKind);
  return (
    <Panel eyebrow="By kind" title="Storage">
      <Donut
        slices={slices.map((s) => ({ ...s, display: formatBytes(s.value) }))}
        total={formatBytes(storage.totalBytes)}
        caption="Used"
      />
      <ul className="m-0 list-none p-0">
        {slices.map((s) => (
          <li key={s.label} className="flex items-center gap-2.5 border-t border-white/[.07] py-2.5 text-[14px]">
            <span aria-hidden="true" className="h-2.5 w-2.5 flex-none rounded-full" style={{ background: s.color }} />
            <span className="flex-1 text-body">{s.label}</span>
            <span className="font-mono text-[12px] text-ink">{formatBytes(s.value)}</span>
          </li>
        ))}
      </ul>
      {(storage.unusedCount > 0 || storage.pendingCount > 0) && (
        <div className="flex flex-col gap-1 text-[12.5px] text-muted">
          {storage.unusedCount > 0 && (
            <Link href="/admin/files" className="flex min-h-9 items-center gap-2 hover:text-ink">
              {storage.unusedCount} unused file{storage.unusedCount === 1 ? "" : "s"} · {formatBytes(storage.unusedBytes)}
              <Icon name="arrowRight" size={14} />
            </Link>
          )}
          {storage.pendingCount > 0 && (
            <Link href="/admin/files" className="flex min-h-9 items-center gap-2 hover:text-ink">
              {storage.pendingCount} unfinished upload{storage.pendingCount === 1 ? "" : "s"}
              <Icon name="arrowRight" size={14} />
            </Link>
          )}
        </div>
      )}
    </Panel>
  );
}

function Trend({ downloads }: { downloads: StatsOverview["downloads"] }) {
  const days = downloads.byDay;
  const first = days[0];
  const last = days.at(-1);
  const total = downloads.last30Days;
  const peak = days.reduce((a, b) => (b.count > a.count ? b : a), days[0] ?? { date: "", count: 0 });
  const range = first && last ? `${shortDay(first.date)} – ${shortDay(last.date)}` : "";
  return (
    <Panel
      eyebrow="Downloads · last 30 days"
      title={`${total.toLocaleString("en-GB")} download${total === 1 ? "" : "s"}`}
      actions={<span className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">Per day · {range}</span>}
    >
      {total === 0 ? (
        <div className="flex h-[280px] items-center justify-center">
          <EmptyState
            icon="downloads"
            title="No downloads yet"
            line="When someone downloads a file from your site, it shows up here day by day."
          />
        </div>
      ) : (
        <AreaChart
          data={days}
          unit="download"
          label={`Downloads per day, ${range}: ${total} in total, most on ${shortDay(peak.date)} with ${peak.count}. Arrow keys read each day.`}
        />
      )}
    </Panel>
  );
}

function TopList({ top }: { top: StatsOverview["downloads"]["top"] }) {
  const max = Math.max(1, ...top.map((t) => t.downloadCount));
  return (
    <Panel eyebrow="Top 5 · all time" title="Most downloaded">
      {top.length === 0 ? (
        <EmptyState icon="star" title="Nothing to rank yet" line="The five most downloaded items appear here." />
      ) : (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {top.map((item, i) => (
            <li key={item.id}>
              <Link href={`/admin/downloads/${item.id}`} className="flex min-h-11 flex-col justify-center gap-2 rounded-lg hover:text-orange-light">
                <span className="flex items-baseline gap-3 text-[14px]">
                  <span className="font-mono text-[11px] text-mono">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                  <span className="font-mono text-[12px]">{item.downloadCount.toLocaleString("en-GB")}</span>
                </span>
                <span aria-hidden="true" className="block h-1 rounded-full bg-white/[.06]">
                  <span
                    className="block h-1 rounded-full bg-gradient-to-r from-orange/45 to-orange"
                    style={{ width: `${(item.downloadCount / max) * 100}%` }}
                  />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function DownloadThumb({ id, updatedAt }: { id: string; updatedAt: string }) {
  const detail = useDownloadDetail(id, true, updatedAt);
  if (!detail) return <span className="h-10 w-16 flex-none rounded-xl bg-white/[.05]" />;
  return (
    <CoverThumb
      cover={detail.cover}
      label={detail.fileTypeLabel ?? derivedTypeLabel(detail)}
      seed={detail.slug}
      className="h-10 w-16 !rounded-xl"
    />
  );
}

/** The words the state badges use. */
const STATE_WORDS = { live: "Live", draft: "Draft", hidden_category: "Hidden", no_files: "No files yet" } as const;

function RecentEdits({ items }: { items: StatsOverview["recentContent"] }) {
  return (
    <Panel eyebrow="Activity" title="Recent edits">
      {items.length === 0 ? (
        <EmptyState icon="edit" title="No edits yet" line="Cuts and downloads you change are listed here." />
      ) : (
        <ul className="m-0 list-none p-0">
          {items.slice(0, 5).map((item) => (
            <li key={`${item.type}-${item.id}`} className="border-t border-white/[.07]">
              <Link href={item.adminPath} className="flex items-center gap-4 py-3 hover:text-orange-light">
                {item.type === "download" ? (
                  <DownloadThumb id={item.id} updatedAt={item.updatedAt} />
                ) : (
                  <span className="flex h-10 w-16 flex-none items-center justify-center">
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-white/[.1] to-white/[.02] text-body">
                      <Icon name="portfolio" size={16} />
                    </span>
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-[14px] font-semibold">{item.title}</span>
                  <span className="text-[12px] text-muted">
                    {item.type === "portfolio" ? "Cut" : "Download"} · {STATE_WORDS[item.publicState]}
                  </span>
                </span>
                <span className="flex-none font-mono text-[11px] uppercase tracking-[.1em] text-mono">
                  <RelativeTime value={item.updatedAt} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function RecentUploads({ assets }: { assets: StatsOverview["recentUploads"] }) {
  return (
    <section aria-labelledby="recent-uploads" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono">Library</span>
          <h2 id="recent-uploads" className="m-0 font-anton text-[28px] font-normal uppercase leading-none text-ink">
            Recently uploaded
          </h2>
        </div>
        <Button variant="secondary" size="sm" href="/admin/files" iconRight="arrowRight">
          All files
        </Button>
      </div>
      {assets.length === 0 ? (
        <Panel>
          <EmptyState icon="files" title="No files yet" line="Everything you upload to a cut, a download or a client is kept here." />
        </Panel>
      ) : (
        <ul className="m-0 grid list-none grid-cols-2 gap-4 p-0 sm:grid-cols-3 lg:grid-cols-4">
          {assets.map((asset) => (
            <li key={asset.id} className="min-w-0">
              <Link href={asset.usage[0]?.adminPath ?? "/admin/files"} className="flex flex-col gap-2.5">
                <span className="relative block">
                  <AssetPreview src={asset.url} kind={asset.kind} ext={asset.ext} purpose={asset.purpose} className="aspect-[2/1] w-full rounded-2xl bg-gradient-to-br from-white/[.06] to-teal/[.08]" />
                  {asset.durationSeconds != null && (
                    <span className="absolute bottom-2 right-2 rounded-full bg-base/75 px-2.5 py-0.5 font-mono text-[11px] text-ink">
                      {formatDuration(asset.durationSeconds)}
                    </span>
                  )}
                </span>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-[13px]">{asset.originalName}</span>
                  <span className="font-mono text-[11px] uppercase tracking-[.1em] text-mono">
                    <RelativeTime value={asset.createdAt} /> · {formatBytes(asset.sizeBytes)}
                  </span>
                </span>
              </Link>
              {asset.broken && (
                <BrokenNote
                  className="mt-2"
                  action={
                    <Button variant="secondary" size="sm" icon="upload" href={asset.usage[0]?.adminPath ?? "/admin/files"}>
                      {asset.usage.length ? "Replace" : "See in Files"}
                    </Button>
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function OverviewScreen({ stats, notice }: { stats: StatsOverview | null; notice?: React.ReactNode }) {
  const missing = stats?.counts.portfolioWithoutPreview ?? 0;
  const unavailable = stats?.counts.downloadsWithoutFiles ?? 0;
  const waiting = (stats as (StatsOverview & { pendingReviews?: number }) | null)?.pendingReviews ?? 0;
  return (
    <>
      <PageHeader
        number="01"
        eyebrow="Studio"
        title="Overview"
        description="Here is what the site is showing today."
        actions={
          <>
            <Button icon="plus" href="/admin/portfolio/new">
              New cut
            </Button>
            <Button variant="secondary" icon="downloads" href="/admin/downloads/new">
              New download
            </Button>
            <Button variant="secondary" icon="upload" href="/admin/videos?upload=1">
              Upload video
            </Button>
          </>
        }
      />
      {notice}
      {stats && (
        <>
          <StatStrip counts={stats.counts} storage={stats.storage} />
          {waiting > 0 && (
            <Notice
              icon="star"
              title={`Comments waiting: ${waiting}`}
              action={
                <Button variant="secondary" size="sm" href="/admin/reviews?status=pending" iconRight="arrowRight">
                  {waiting === 1 ? "Read it" : "Read them"}
                </Button>
              }
            >
              Visitors do not see {waiting === 1 ? "it" : "them"} until you approve.
            </Notice>
          )}
          {missing > 0 && (
            <Notice
              icon="images"
              title={`${missing} cut${missing === 1 ? " has" : "s have"} no preview image.`}
              action={
                <Button variant="secondary" size="sm" href="/admin/portfolio?missing=cover" iconRight="arrowRight">
                  {missing === 1 ? "Add it" : "Add them"}
                </Button>
              }
            >
              Without one, visitors only see a colour wash on a cut’s card.
            </Notice>
          )}
          {unavailable > 0 && (
            <Notice
              icon="downloads"
              title={`${unavailable} published download${unavailable === 1 ? " has" : "s have"} no files.`}
              action={
                <Button variant="secondary" size="sm" href="/admin/downloads?status=no_files" iconRight="arrowRight">
                  {unavailable === 1 ? "Show it" : "Show them"}
                </Button>
              }
            >
              Visitors cannot see {unavailable === 1 ? "it" : "them"} until the current version has a file.
            </Notice>
          )}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)]">
            <Storage storage={stats.storage} />
            <Trend downloads={stats.downloads} />
          </div>
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <TopList top={stats.downloads.top} />
            <RecentEdits items={stats.recentContent} />
          </div>
          <RecentUploads assets={stats.recentUploads} />
        </>
      )}
      {!stats && <SectionLabel>Statistics are unavailable right now</SectionLabel>}
    </>
  );
}
