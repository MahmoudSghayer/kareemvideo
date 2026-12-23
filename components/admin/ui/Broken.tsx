// An asset whose stored file no longer matches what was verified at upload (`broken` in the DTO).
import type { ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon } from "../icons";

export const BROKEN_MESSAGE = "This file changed after it was uploaded and was taken off the site. Upload it again.";

export function BrokenNote({ name, action, className }: { name?: string; action?: ReactNode; className?: string }) {
  return (
    <div
      data-broken=""
      className={cx("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-danger/[.12] px-4 py-3 text-[13px] leading-relaxed text-danger", className)}
    >
      <Icon name="alert" size={16} className="flex-none" />
      <span className="min-w-[min(180px,100%)] flex-1">
        {name && <strong className="break-all font-semibold">{name}: </strong>}
        {BROKEN_MESSAGE}
      </span>
      {action}
    </div>
  );
}
