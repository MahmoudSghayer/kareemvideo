"use client";

import { Fragment, useEffect, useRef, useState } from "react";

export interface HeadingPart {
  text: string;
  style?: React.CSSProperties;
  /** Reveal as one piece (needed for gradient-clipped text). */
  whole?: boolean;
  /** Start this part on a new line. */
  br?: boolean;
}

/** Display heading whose words rise out of a clip, once, when scrolled into view. */
export function SplitHeading({
  as: Tag = "h2",
  parts,
  style,
}: {
  as?: "h1" | "h2" | "h3";
  parts: HeadingPart[];
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLHeadingElement | null>(null);
  const [state, setState] = useState<"hidden" | "in" | "done">("hidden");

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setState("in");
        // Once settled, drop the clip so no glyph or diacritic can stay cut off.
        timer = window.setTimeout(() => setState("done"), 1700);
      },
      { threshold: 0.2, rootMargin: "0px 0px -6% 0px" }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  let index = 0;
  return (
    <Tag ref={ref} data-split={state} style={style}>
      {parts.map((part, p) => (
        <Fragment key={p}>
          {part.br ? <br /> : p > 0 ? " " : null}
          {(part.whole ? [part.text] : part.text.split(" ")).map((chunk, c) => {
            // Words tied by a no-break space (a dash to the word before it) may not part.
            const words = (part.whole ? [chunk] : chunk.split("\u00a0")).map((word, w) => (
              <Fragment key={w}>
                {w > 0 ? "\u00a0" : null}
                <span data-w>
                  <span data-whole={part.whole || undefined} style={{ ...part.style, transitionDelay: `${index++ * 70}ms` }}>{word}</span>
                </span>
              </Fragment>
            ));
            return (
              <Fragment key={c}>
                {c > 0 ? " " : null}
                {words.length > 1 ? <span style={{ whiteSpace: "nowrap" }}>{words}</span> : words}
              </Fragment>
            );
          })}
        </Fragment>
      ))}
    </Tag>
  );
}
