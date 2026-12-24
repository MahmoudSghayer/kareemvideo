// Put this first on every dashboard page: on phones it sits in the top bar next to the menu.
//
//   <PageHeader number="02" eyebrow="Content · 8 cuts" title="Featured cuts"
//     description="Drag to reorder." actions={<Button icon="plus">New cut</Button>}
//     back={{ href: "/admin/portfolio", label: "All cuts" }} />
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../icons";

export interface PageHeaderProps {
  title: string;
  number?: string;
  eyebrow: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  /** A single round button shown at the top right on phones. */
  mobileAction?: ReactNode;
}

export function PageHeader({ title, number, eyebrow, description, actions, back, mobileAction }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div className="flex min-w-0 flex-col gap-2.5 max-lg:-mt-[72px] max-lg:min-h-11 max-lg:w-full max-lg:flex-col-reverse max-lg:items-center max-lg:justify-center max-lg:gap-1 max-lg:px-12 max-lg:text-center">
          {back && (
            <Link href={back.href} className="inline-flex min-h-9 w-fit items-center gap-2.5 text-[13.5px] text-body hover:text-ink max-lg:hidden">
              <Icon name="arrowLeft" size={16} />
              {back.label}
            </Link>
          )}
          <span className="font-mono text-[11px] font-medium uppercase tracking-[.2em] text-mono max-lg:text-[10px] max-lg:tracking-[.1em]">
            {number && (
              <span className="max-lg:hidden">
                <span className="text-orange">{number}</span> ——{" "}
              </span>
            )}
            {eyebrow}
          </span>
          <h1 className="m-0 break-words font-anton text-[28px] font-normal uppercase leading-none tracking-[.005em] text-ink [text-wrap:balance] lg:text-[60px] lg:leading-[.98]">
            {title}
          </h1>
          {description && <p className="m-0 max-w-[68ch] text-[16px] text-body max-lg:hidden">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
      {back && (
        <Link href={back.href} className="inline-flex min-h-11 w-fit items-center gap-2.5 text-[13.5px] text-body hover:text-ink lg:hidden">
          <Icon name="arrowLeft" size={16} />
          {back.label}
        </Link>
      )}
      {mobileAction && <div className="absolute right-4 top-4 lg:hidden">{mobileAction}</div>}
    </div>
  );
}
