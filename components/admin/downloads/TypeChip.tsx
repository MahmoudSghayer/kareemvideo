import { FileTypePoster } from "@/components/downloads/FileTypePoster";
import { cx } from "@/lib/admin/cx";
import type { AssetDTO } from "@/lib/content/types";

/** The cover, or the poster the site draws where there is none. */
export function CoverThumb({
  cover,
  label,
  seed,
  className,
}: {
  cover: AssetDTO | null;
  label: string;
  seed: string;
  className?: string;
}) {
  return (
    <span className={cx("relative block flex-none overflow-hidden rounded-2xl", className)}>
      {cover?.url ? (
        <img src={cover.url} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
      ) : (
        <FileTypePoster label={label} seed={seed} />
      )}
    </span>
  );
}
