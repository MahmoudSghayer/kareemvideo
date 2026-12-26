"use client";

// One cut in the manager: the wide card for a featured cut, the compact row for the rest.

import Link from "next/link";
import { useState, type DragEvent, type ReactNode } from "react";
import { Button, Checkbox, DropdownMenu, Icon, IconButton, ProgressBar, RelativeTime, StatusPill, type SortableRenderContext } from "@/components/admin/ui";
import { cx } from "@/lib/admin/cx";
import type { PortfolioItemDTO } from "@/lib/content/types";
import { BrokenNote } from "@/components/admin/ui/Broken";
import { StateBadge } from "@/components/admin/ui/StateBadge";
import { Thumb } from "./Thumb";

export interface CutRowProps {
  item: PortfolioItemDTO;
  position: number;
  category: string | null;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  /** Upload progress of a preview image on its way, or undefined. */
  uploading: number | undefined;
  onPickCover: () => void;
  onDropCover: (file: File) => void;
  onTogglePublish: () => void;
  onToggleFeatured: () => void;
  onDelete: () => void;
  onEdit: () => void;
  context: SortableRenderContext;
}

/** An image dropped on a cut that has no picture becomes its preview image. */
function useImageDrop(enabled: boolean, onFile: (file: File) => void) {
  const [over, setOver] = useState(false);
  if (!enabled) return { over: false, handlers: {} };
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setOver(true);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event: DragEvent) => {
        setOver(false);
        const file = event.dataTransfer.files[0];
        // Anything else falls through to the page, which adds it as a new cut.
        if (!file?.type.startsWith("image/")) return;
        event.preventDefault();
        onFile(file);
      },
    },
  };
}

function Actions({ item, onTogglePublish, onToggleFeatured, onDelete }: CutRowProps) {
  const live = item.status === "published";
  return (
    <span className="flex flex-none items-center gap-0.5">
      <IconButton icon={live ? "eye" : "eyeOff"} label={`${live ? "Unpublish" : "Publish"} ${item.title}`} onClick={onTogglePublish} />
      <IconButton
        icon="star"
        label={`${item.isFeatured ? "Stop featuring" : "Feature"} ${item.title}`}
        tone={item.isFeatured ? "accent" : "default"}
        aria-pressed={item.isFeatured}
        onClick={onToggleFeatured}
      />
      <IconButton icon="edit" label={`Edit ${item.title}`} href={`/admin/portfolio/${item.id}`} />
      <IconButton icon="trash" label={`Delete ${item.title}`} tone="danger" onClick={onDelete} />
    </span>
  );
}

function PhoneMenu(props: CutRowProps) {
  const { item } = props;
  return (
    <DropdownMenu
      label={`Actions for ${item.title}`}
      items={[
        { label: "Edit", icon: "edit", onSelect: props.onEdit },
        { label: item.cover ? "Change preview image" : "Add preview image", icon: "imagePlus", onSelect: props.onPickCover },
        { label: item.status === "published" ? "Unpublish" : "Publish", icon: item.status === "published" ? "eyeOff" : "eye", onSelect: props.onTogglePublish },
        { label: item.isFeatured ? "Stop featuring" : "Feature", icon: "star", onSelect: props.onToggleFeatured },
        { label: "Delete", icon: "trash", tone: "danger", onSelect: props.onDelete },
      ]}
    />
  );
}

function AddPreview({ onClick, uploading, title }: { onClick: () => void; uploading: number | undefined; title: string }) {
  if (uploading !== undefined) return <ProgressBar value={uploading} label={`Uploading the preview image for ${title}`} className="max-w-[180px]" />;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Add preview image to ${title}`}
      className="inline-flex min-h-11 w-fit items-center gap-2 rounded-full border border-orange-light/40 bg-orange/[.14] px-3.5 text-[12.5px] font-semibold text-orange-light transition-colors hover:bg-orange/25 lg:min-h-8"
    >
      <Icon name="plus" size={14} />
      <span>
        Add <span className="max-sm:hidden">preview </span>image
      </span>
    </button>
  );
}

/** For a cut whose picture or file was taken off the site, with the way to replace it. */
function CutBroken({ item, onPickCover }: { item: CutRowProps["item"]; onPickCover: () => void }) {
  const action = (label: string, props: { href: string } | { onClick: () => void }) => (
    <Button variant="secondary" size="sm" icon="upload" {...props}>
      {label}
    </Button>
  );
  return (
    <>
      {item.media?.broken && <BrokenNote name={item.media.originalName} action={action("Replace file", { href: `/admin/portfolio/${item.id}` })} />}
      {item.cover?.broken && <BrokenNote name={item.cover.originalName} action={action("Replace image", { onClick: onPickCover })} />}
    </>
  );
}

const Chip = ({ children, className }: { children: ReactNode; className?: string }) => (
  <span className={cx("inline-flex h-[26px] max-w-full items-center truncate rounded-full border border-white/[.14] px-3 text-[12px] text-body", className)}>{children}</span>
);

export function FeaturedCard(props: CutRowProps & { movable: boolean }) {
  const { item, context, uploading } = props;
  const drop = useImageDrop(!item.hasPreview, props.onDropCover);
  const href = `/admin/portfolio/${item.id}`;
  return (
    <div
      {...drop.handlers}
      className={cx("ka-panel relative flex items-center gap-3 overflow-hidden p-3 lg:flex-wrap lg:gap-x-5 lg:gap-y-2 lg:p-4 lg:pr-5 xl:flex-nowrap xl:gap-6 max-lg:!p-0", (drop.over || props.selected) && "ka-panel-accent")}
    >
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(50%_120%_at_0%_50%,rgba(255,106,44,.13),transparent_70%)]" />
      {props.movable && <span className="relative flex-none max-lg:absolute max-lg:right-16 max-lg:top-4 max-lg:z-10">{context.handle}</span>}
      <div className="relative flex-none max-lg:w-full lg:w-[240px] xl:w-[336px]">
        <Thumb item={item} badge={false} className="aspect-video w-full lg:aspect-[336/160] lg:rounded-2xl" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#08090C]/95 via-[#08090C]/35 to-transparent lg:hidden" />
        <span className="absolute left-2 top-1 lg:left-2.5 lg:top-2">
          <Checkbox checked={props.selected} onChange={props.onSelect} label={`Select ${item.title}`} hideLabel />
        </span>
        <button
          type="button"
          onClick={props.onPickCover}
          disabled={uploading !== undefined}
          className="absolute bottom-2.5 left-2.5 max-lg:hidden inline-flex min-h-11 items-center gap-2 rounded-full border border-white/[.14] bg-[#08090C]/70 px-3.5 text-[12px] font-medium text-ink backdrop-blur hover:border-orange-light/50 lg:min-h-8"
        >
          <Icon name="imagePlus" size={15} />
          {uploading !== undefined ? `Uploading ${Math.floor(uploading * 100)}%` : item.hasPreview ? "Change preview" : "Add preview image"}
        </button>
        {item.mediaType === "video" && item.media?.durationSeconds != null && (
          <span className="absolute bottom-4 right-3 max-lg:hidden font-mono text-[11px] text-ink [text-shadow:0_1px_6px_#000]">
            {new Date(item.media.durationSeconds * 1000).toISOString().slice(14, 19)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5 max-lg:absolute max-lg:inset-x-4 max-lg:bottom-3 max-lg:gap-1.5 lg:relative lg:basis-[200px]">
        <span className="flex flex-wrap gap-2">
          <StatusPill status="featured" />
          <StateBadge state={item.publicState} />
        </span>
        <Link href={href} className="w-fit break-words max-lg:py-2 font-anton text-[30px] uppercase leading-none text-ink hover:text-orange-light lg:text-[40px]">
          {item.title}
        </Link>
        {item.metaLine && <span className="font-mono text-[11px] uppercase tracking-[.14em] text-teal">{item.metaLine}</span>}
        <CutBroken item={item} onPickCover={props.onPickCover} />
        <span className="flex flex-wrap gap-1.5 max-lg:hidden">
          {item.tags.slice(0, 3).map((tag) => (
            <Chip key={tag}>{tag}</Chip>
          ))}
          {item.tags.length === 0 && props.category && <Chip>{props.category}</Chip>}
        </span>
      </div>
      <div className="flex flex-none flex-col items-end gap-9 max-lg:absolute max-lg:right-2 max-lg:top-2 lg:relative lg:max-xl:basis-full lg:max-xl:flex-row lg:max-xl:justify-end">
        <span className="text-[13px] text-mono max-xl:hidden">
          Edited <RelativeTime value={item.updatedAt} />
        </span>
        <span className="max-lg:hidden">
          <Actions {...props} />
        </span>
        <span className="rounded-full bg-[#08090C]/70 lg:hidden">
          <PhoneMenu {...props} />
        </span>
      </div>
    </div>
  );
}

export function CutRow(props: CutRowProps) {
  const { item, context, uploading } = props;
  const drop = useImageDrop(!item.hasPreview, props.onDropCover);
  return (
    <div
      {...drop.handlers}
      className={cx(
        "flex items-center gap-2 border-t border-white/[.07] px-2 py-3 lg:gap-3.5 lg:px-4 lg:py-4",
        props.selected && "bg-gradient-to-r from-orange/[.14] via-orange/[.05] to-transparent",
        drop.over && "bg-orange/[.12]",
      )}
    >
      {/* Stacked on phones, where the title needs the width. */}
      <span className="flex flex-none flex-col items-center lg:flex-row lg:gap-3.5">
        <Checkbox checked={props.selected} onChange={props.onSelect} label={`Select ${item.title}`} hideLabel />
        {context.handle}
      </span>
      <span aria-hidden="true" className="w-6 flex-none font-mono text-[11px] text-mono max-xl:hidden">
        {String(props.position).padStart(2, "0")}
      </span>
      <Thumb item={item} className="h-[62px] w-[84px] rounded-2xl sm:h-[66px] sm:w-[104px] xl:h-[78px] xl:w-[136px]" />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <Link href={`/admin/portfolio/${item.id}`} className="w-fit max-w-full break-words max-lg:py-2.5 max-lg:-my-2.5 lg:truncate font-anton text-[19px] uppercase leading-tight text-ink hover:text-orange-light lg:text-[22px]">
          {/* Clamped inside the link: on the link itself a third line would show in its padding. */}
          <span className="max-lg:line-clamp-2">{item.title}</span>
        </Link>
        {item.metaLine && <span className="truncate font-mono text-[11px] uppercase tracking-[.14em] text-mono">{item.metaLine}</span>}
        {!item.hasPreview && <AddPreview onClick={props.onPickCover} uploading={uploading} title={item.title} />}
        {item.hasPreview && uploading !== undefined && <ProgressBar value={uploading} label={`Uploading the preview image for ${item.title}`} className="max-w-[180px]" />}
        <CutBroken item={item} onPickCover={props.onPickCover} />
        <span className="xl:hidden">
          <StateBadge state={item.publicState} />
        </span>
      </div>
      <span className="w-[128px] flex-none max-xl:hidden">{props.category && <Chip>{props.category}</Chip>}</span>
      <span className="w-[112px] flex-none max-xl:hidden">
        <StateBadge state={item.publicState} />
      </span>
      <span className="w-[84px] flex-none text-[13px] text-mono max-xl:hidden">
        <RelativeTime value={item.updatedAt} />
      </span>
      <span className="max-lg:hidden">
        <Actions {...props} />
      </span>
      <span className="lg:hidden">
        <PhoneMenu {...props} />
      </span>
    </div>
  );
}
