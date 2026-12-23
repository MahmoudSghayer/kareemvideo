// <StatusPill status="published" />   <Badge tone="orange" icon="star">Featured</Badge>
import type { ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";

export type Tone = "neutral" | "teal" | "orange" | "success" | "danger" | "amber";

const TONES: Record<Tone, string> = {
  neutral: "bg-white/[.07] text-body",
  teal: "bg-teal/[.12] text-teal",
  orange: "bg-orange/[.14] text-orange-light",
  success: "bg-success/[.12] text-success",
  danger: "bg-danger/[.12] text-danger",
  amber: "bg-[#FFC15C]/[.14] text-[#FFC15C]",
};

export const Dot = ({ className, glow }: { className?: string; glow?: boolean }) => (
  <span aria-hidden="true" className={cx("inline-block h-[7px] w-[7px] flex-none rounded-full bg-current", glow && "shadow-[0_0_10px_currentColor]", className)} />
);

export function Badge({
  tone = "neutral",
  icon,
  dot,
  children,
  className,
}: {
  tone?: Tone;
  icon?: IconName;
  dot?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex h-6 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 font-mono text-[10.5px] font-medium uppercase tracking-[.16em]",
        TONES[tone],
        className,
      )}
    >
      {dot && <Dot className="!h-1.5 !w-1.5" />}
      {icon && <Icon name={icon} size={12} />}
      {children}
    </span>
  );
}

const STATUSES = {
  published: { tone: "teal", label: "Published", dot: true },
  draft: { tone: "neutral", label: "Draft", dot: false },
  featured: { tone: "orange", label: "Featured", dot: false },
  hidden: { tone: "amber", label: "Hidden", dot: false },
  visible: { tone: "teal", label: "Visible", dot: true },
  current: { tone: "teal", label: "Current", dot: false },
} as const;

export type Status = keyof typeof STATUSES;

export function StatusPill({ status, className }: { status: Status; className?: string }) {
  const { tone, label, dot } = STATUSES[status];
  return (
    <Badge tone={tone} dot={dot} icon={status === "featured" ? "star" : undefined} className={className}>
      {label}
    </Badge>
  );
}
