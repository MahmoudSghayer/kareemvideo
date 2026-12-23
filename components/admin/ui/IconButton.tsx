"use client";

// <IconButton icon="trash" label="Delete BMW M4" tone="danger" onClick={remove} />

import Link from "next/link";
import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes } from "react";
import { cx } from "@/lib/admin/cx";
import { Icon, type IconName } from "../icons";

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Accessible name; icon-only buttons must have one. */
  label: string;
  tone?: "default" | "danger" | "accent";
  variant?: "plain" | "solid";
  href?: string;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, tone = "default", variant = "plain", href, className, type = "button", ...rest },
  ref,
) {
  const classes = cx(
    "inline-flex h-11 w-11 flex-none items-center justify-center rounded-full transition-colors duration-150 disabled:opacity-40 aria-disabled:pointer-events-none aria-disabled:opacity-40 lg:h-9 lg:w-9",
    variant === "solid" && "border border-white/[.12] bg-white/[.05]",
    tone === "danger" && "text-muted hover:bg-danger/15 hover:text-danger",
    tone === "accent" && "bg-orange/15 text-orange-light hover:bg-orange/25 hover:text-orange-light",
    tone === "default" && "text-muted hover:bg-white/[.07] hover:text-ink",
    className,
  );
  if (href !== undefined) {
    const shared = rest as AnchorHTMLAttributes<HTMLAnchorElement>;
    if (rest.disabled) {
      return (
        <a {...shared} onClick={undefined} role="link" aria-disabled="true" className={classes} aria-label={label} title={label}>
          <Icon name={icon} size={17} />
        </a>
      );
    }
    return (
      <Link {...shared} href={href} className={classes} aria-label={label} title={label}>
        <Icon name={icon} size={17} />
      </Link>
    );
  }
  return (
    <button ref={ref} type={type} className={classes} aria-label={label} title={label} {...rest}>
      <Icon name={icon} size={17} />
    </button>
  );
});
