"use client";

import Link from "next/link";
import { forwardRef, type ComponentProps } from "react";
import { useTransitionNavigate } from "./PageTransition";

type Props = Omit<ComponentProps<typeof Link>, "href"> & { href: string };

/** Drop-in for next/link that plays the page wipe on internal navigations. */
export const TransitionLink = forwardRef<HTMLAnchorElement, Props>(function TransitionLink(
  { href, onClick, target, ...rest },
  ref
) {
  const navigate = useTransitionNavigate();

  // next/link would route a download link itself, so it has to be a plain anchor.
  if (rest.download !== undefined && rest.download !== false) {
    const { prefetch, replace, scroll, shallow, passHref, legacyBehavior, locale, as, ...anchor } = rest;
    return <a ref={ref} href={href} target={target} onClick={onClick} {...anchor} />;
  }

  return (
    <Link
      ref={ref}
      href={href}
      target={target}
      {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if ((target && target !== "_self") || !/^[/#?]/.test(href) || href.startsWith("//")) return;
        e.preventDefault();
        navigate(href);
      }}
    />
  );
});
