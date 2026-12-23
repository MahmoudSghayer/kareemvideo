"use client";

import { m } from "framer-motion";
import { forwardRef, type ReactNode } from "react";

const EASE = [0.16, 1, 0.3, 1] as const;

type MotionTag = "div" | "a" | "h2" | "h3" | "p" | "form" | "li" | "span" | "section" | "article";

type RevealProps = {
  as?: MotionTag;
  delay?: number; // ms (mirrors data-rd)
  children?: ReactNode;
  style?: React.CSSProperties;
  className?: string;
  href?: string;
  target?: string;
  rel?: string;
} & { [key: `data-${string}`]: string | boolean | undefined };

// Standard reveal: fade up once when ~12% in view. Reduced motion is handled in
// CSS ([data-reveal]) so server and client markup stay identical.
export const Reveal = forwardRef<HTMLElement, RevealProps>(function Reveal(
  { as = "div", delay = 0, children, ...rest },
  ref
) {
  const M = m[as] as React.ElementType;
  return (
    <M
      ref={ref}
      data-reveal
      initial={{ opacity: 0, y: 30 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.12, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.95, ease: EASE, delay: delay / 1000 }}
      {...rest}
    >
      {children}
    </M>
  );
});
