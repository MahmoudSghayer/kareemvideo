"use client";

// Drag to reorder with mouse, touch or keyboard (focus the grip, Space, arrows, Space).
// The new order shows at once and rolls back if onReorder rejects. One save runs at a time.
// Put the saved order into `items` when onReorder succeeds:
//
//   <SortableList items={cuts} getLabel={(c) => c.title}
//     onReorder={async (ids) => {
//       await api.put("/api/admin/portfolio/order", { ids });
//       setCuts((all) => ids.map((id) => all.find((c) => c.id === id)!));
//     }}
//     renderItem={(cut, { handle, index }) => <div className="flex gap-4">{handle}{cut.title}</div>} />
//
// <SortableGrid> is the same for thumbnails; `handle` sits wherever renderItem puts it.

import {
  closestCenter,
  defaultDropAnimation,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
  type SortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";
import { Portal } from "./Portal";
import { useToast } from "./Toast";
import { useEscapeLayer } from "./use-modal";
import { applyOrder } from "@/lib/admin/reorder";

export interface SortableRenderContext {
  handle: ReactNode;
  index: number;
  /** True for the lifted copy that follows the pointer. */
  overlay: boolean;
}

export interface SortableListProps<T extends { id: string }> {
  items: T[];
  onReorder: (ids: string[]) => Promise<unknown> | void;
  /** The order is put back either way; without this a toast says so. */
  onError?: (error: unknown) => void;
  renderItem: (item: T, context: SortableRenderContext) => ReactNode;
  /** Used in screen reader announcements and the grip's name. */
  getLabel?: (item: T) => string;
  disabled?: boolean;
  className?: string;
  itemClassName?: string;
  /** Extra tile after the items that never moves (e.g. "Add"). */
  after?: ReactNode;
}

const GRIP =
  "relative flex h-11 w-9 flex-none before:absolute before:inset-y-0 before:-inset-x-1 before:content-[''] touch-none cursor-grab items-center justify-center rounded-lg text-mono hover:text-ink active:cursor-grabbing disabled:cursor-default disabled:opacity-30";

function Item({
  id,
  label,
  disabled,
  locked,
  className,
  children,
}: {
  id: string;
  label: string;
  disabled?: boolean;
  /** A save is pending: no new drag, but the grip keeps focus. */
  locked: boolean;
  className?: string;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: disabled || locked });
  const style: CSSProperties = { transform: CSS.Translate.toString(transform), transition };
  const handle = (
    <button ref={setActivatorNodeRef} type="button" className={GRIP} disabled={disabled} aria-label={`Reorder ${label}`} {...attributes} {...listeners}>
      <Icon name="grip" />
    </button>
  );
  return (
    <li ref={setNodeRef} style={style} className={cx("relative", className)}>
      {/* The vacated slot reads as a drop target while its copy is in the air. */}
      <div className={cx("h-full", isDragging && "rounded-2xl outline-dashed outline-1 outline-orange/60 [&>*]:opacity-20")}>{children(handle)}</div>
    </li>
  );
}

function Sortable<T extends { id: string }>({
  items,
  onReorder,
  onError,
  renderItem,
  getLabel,
  disabled,
  className,
  itemClassName,
  after,
  strategy,
}: SortableListProps<T> & { strategy: SortingStrategy }) {
  const id = useId();
  const toast = useToast();
  const signature = items.map((i) => i.id).join("|");
  const [optimistic, setOptimistic] = useState<{ base: string[]; ids: string[] } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEscapeLayer(activeId !== null);

  const byId = new Map(items.map((i) => [i.id, i]));
  const itemIds = items.map((i) => i.id);
  const override = optimistic && applyOrder(itemIds, optimistic.base, optimistic.ids);
  // The parent has taken over the order, so forget ours for good.
  if (optimistic && !override) setOptimistic(null);
  const ordered = override ? override.map((key) => byId.get(key)!) : items;
  const ids = ordered.map((i) => i.id);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const labelOf = (key: string | number) => {
    const item = byId.get(String(key));
    return item && getLabel ? getLabel(item) : `item ${ids.indexOf(String(key)) + 1}`;
  };
  const positionOf = (key: string | number) => `${ids.indexOf(String(key)) + 1} of ${ids.length}`;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${labelOf(active.id)}, position ${positionOf(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${labelOf(active.id)} is at position ${positionOf(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) => (over ? `Dropped ${labelOf(active.id)} at position ${positionOf(over.id)}.` : "Dropped."),
    onDragCancel: ({ active }) => `Cancelled. ${labelOf(active.id)} is back where it was.`,
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || active.id === over.id) return;
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    // What was on screen until now is the last order the server confirmed.
    const previous = optimistic;
    setOptimistic({ base: itemIds, ids: next });
    setSaving(true);
    try {
      await onReorder(next);
    } catch (error) {
      setOptimistic(previous);
      if (onError) onError(error);
      else toast.error("Could not save the new order", "It has been put back.");
    } finally {
      setSaving(false);
    }
  };

  const activeItem = activeId ? byId.get(activeId) : undefined;

  return (
    <DndContext
      id={id}
      sensors={sensors}
      collisionDetection={closestCenter}
      accessibility={{ announcements }}
      onDragStart={({ active }) => setActiveId(String(active.id))}
      onDragCancel={() => setActiveId(null)}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={ids} strategy={strategy}>
        <ul className={cx("m-0 list-none p-0", className)}>
          {ordered.map((item, index) => (
            <Item key={item.id} id={item.id} label={labelOf(item.id)} disabled={disabled} locked={saving} className={itemClassName}>
              {(handle) => renderItem(item, { handle, index, overlay: false })}
            </Item>
          ))}
          {after}
        </ul>
      </SortableContext>
      <Portal>
        <DragOverlay dropAnimation={{ ...defaultDropAnimation, duration: 220, easing: "cubic-bezier(.16,1,.3,1)" }}>
          {activeItem && (
            <div className="-rotate-[0.8deg] cursor-grabbing overflow-hidden rounded-[18px] border border-orange-light/40 bg-[#1a1d26] shadow-[0_30px_60px_-20px_rgba(0,0,0,.9),0_0_30px_-10px_rgba(255,106,44,.4)]">
              {renderItem(activeItem, {
                handle: (
                  <span className={cx(GRIP, "text-orange-light")}>
                    <Icon name="grip" />
                  </span>
                ),
                index: ids.indexOf(activeItem.id),
                overlay: true,
              })}
            </div>
          )}
        </DragOverlay>
      </Portal>
    </DndContext>
  );
}

export function SortableList<T extends { id: string }>(props: SortableListProps<T>) {
  return <Sortable {...props} strategy={verticalListSortingStrategy} />;
}

export function SortableGrid<T extends { id: string }>({ className, ...props }: SortableListProps<T>) {
  return (
    <Sortable
      {...props}
      strategy={rectSortingStrategy}
      className={cx("grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-4", className)}
    />
  );
}
