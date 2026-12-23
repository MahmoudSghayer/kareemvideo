"use client";

// <Button onClick={save} loading={saving}>Save changes</Button>
// <Button variant="secondary" size="sm" icon="external" href="/" target="_blank">View site</Button>
// <Button asChild variant="ghost"><label htmlFor="file">Browse</label></Button>

import Link from "next/link";
import { cloneElement, forwardRef, isValidElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex select-none items-center justify-center gap-2.5 whitespace-nowrap rounded-full font-archivo " +
  "transition-[transform,background-color,border-color,color,box-shadow,filter] duration-200 ease-cine " +
  "active:scale-[.98] disabled:pointer-events-none aria-disabled:pointer-events-none";

const VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-cta font-semibold text-[#160B05] shadow-cta hover:text-[#160B05] hover:brightness-110 " +
    "disabled:bg-none disabled:bg-white/[.06] disabled:text-mono disabled:shadow-none",
  secondary:
    "border border-white/[.14] bg-white/[.04] font-medium text-ink hover:border-white/30 hover:bg-white/[.08] hover:text-ink disabled:opacity-45",
  ghost: "font-medium text-body hover:bg-white/[.06] hover:text-ink disabled:opacity-45",
  danger:
    "border border-white/[.14] bg-white/[.04] font-medium text-danger hover:border-danger hover:bg-danger hover:text-[#1a0505] disabled:opacity-45",
};

// Every size is at least 44px tall on touch screens.
const SIZES: Record<ButtonSize, string> = {
  sm: "min-h-11 px-4 text-[13px] lg:min-h-9",
  md: "min-h-[46px] px-6 text-[14.5px]",
  lg: "min-h-14 px-7 text-[16px]",
};

export function buttonClass(variant: ButtonVariant = "secondary", size: ButtonSize = "md", extra?: string) {
  return cx(BASE, VARIANTS[variant], SIZES[size], extra);
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: IconName;
  iconRight?: IconName;
  /** Renders a link instead of a button. */
  href?: string;
  target?: string;
  /** Styles the single child element instead of rendering a button. */
  asChild?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", loading, icon, iconRight, href, target, asChild, className, children, disabled, type = "button", ...rest },
  ref,
) {
  const classes = buttonClass(variant, size, className);
  if (asChild && isValidElement<{ className?: string }>(children)) {
    return cloneElement(children, { className: cx(classes, children.props.className) });
  }
  const content: ReactNode = (
    <>
      {loading ? <Spinner /> : icon && <Icon name={icon} size={size === "sm" ? 15 : 18} />}
      {children}
      {iconRight && <Icon name={iconRight} size={size === "sm" ? 15 : 18} />}
    </>
  );
  if (href !== undefined) {
    const external = target === "_blank";
    return (
      <Link href={href} target={target} rel={external ? "noopener noreferrer" : undefined} className={classes} aria-label={rest["aria-label"]}>
        {content}
      </Link>
    );
  }
  return (
    <button ref={ref} type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  );
});
