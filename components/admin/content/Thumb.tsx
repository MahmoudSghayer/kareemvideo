// A cut's picture: its preview image, or its palette with a "no preview" glyph.
import { formatDuration } from "@/lib/admin/format";
import { cx } from "@/lib/admin/cx";
import type { PortfolioItemDTO } from "@/lib/content/types";
import { Icon } from "@/components/admin/ui";
import { paletteBackground, previewUrl } from "./model";

export function Thumb({ item, className, badge = true }: { item: PortfolioItemDTO; className?: string; badge?: boolean }) {
  const src = previewUrl(item);
  const seconds = item.mediaType === "video" ? item.media?.durationSeconds : null;
  return (
    <span
      className={cx("relative block flex-none overflow-hidden", !item.hasPreview && "border border-dashed border-orange-light/40", className)}
      style={{ background: paletteBackground(item.palette) }}
    >
      {item.hasPreview && src ? (
        <img src={src} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
      ) : (
        <span className="absolute inset-0 flex items-center justify-center text-orange-light" title="No preview image">
          <Icon name="imagePlus" size={20} />
          <span className="sr-only">No preview image</span>
        </span>
      )}
      {badge && seconds != null && (
        <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-2 py-0.5 font-mono text-[10.5px] text-ink">{formatDuration(seconds)}</span>
      )}
    </span>
  );
}
