"use client";

import { Button, Dialog } from "@/components/admin/ui";
import type { CategoryDTO } from "@/lib/content/types";

/** "Move to…" for a selection of cuts. */
export function CategoryChoice({
  open,
  categories,
  count,
  onClose,
  onChoose,
}: {
  open: boolean;
  categories: CategoryDTO[];
  count: number;
  onClose: () => void;
  onChoose: (categoryId: string | null) => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} size="sm" title="Move to" description={`Choose where ${count === 1 ? "this cut goes" : `these ${count} cuts go`}.`}>
      <div className="flex flex-col gap-2">
        {categories.map((category) => (
          <Button key={category.id} variant="secondary" onClick={() => onChoose(category.id)} className="!justify-between">
            <span>{category.name}</span>
            {!category.isVisible && <span className="font-mono text-[11px] uppercase tracking-[.14em] text-[#FFC15C]">Hidden on site</span>}
          </Button>
        ))}
        <Button variant="ghost" onClick={() => onChoose(null)}>
          No category
        </Button>
      </div>
    </Dialog>
  );
}
