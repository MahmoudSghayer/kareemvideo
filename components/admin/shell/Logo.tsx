import { BrandMark } from "@/components/brand/BrandMark";
import { cx } from "@/lib/admin/cx";

export function StudioLogo({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span className={cx("flex items-end gap-3", className)}>
      <BrandMark size={size} glow />
      <span className="font-mono text-[11px] font-medium uppercase leading-none tracking-[.2em] text-mono">Studio</span>
    </span>
  );
}
