import { cx } from "@/lib/admin/cx";
import type { AssetDTO } from "@/lib/content/types";

/** The cover, or the file type set large where there is none. */
export function CoverThumb({ cover, label, className }: { cover: AssetDTO | null; label: string; className?: string }) {
  return (
    <span
      className={cx(
        "relative flex flex-none items-center justify-center overflow-hidden rounded-2xl bg-[radial-gradient(120%_120%_at_80%_10%,rgba(51,207,214,.34),transparent_55%),radial-gradient(90%_90%_at_10%_100%,rgba(255,106,44,.32),transparent_55%),linear-gradient(150deg,#0b0f15,#141922)]",
        className,
      )}
    >
      {cover?.url ? (
        <img src={cover.url} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <span className="max-w-full truncate px-2 font-mono text-[13px] font-medium uppercase tracking-[.06em] text-ink/90">{label}</span>
      )}
    </span>
  );
}
