"use client";

import { useEffect, useRef } from "react";
import { useLang } from "@/providers/LangProvider";
import { useSmoothScroll } from "@/providers/LenisProvider";
import { tc } from "@/lib/timecode";
import { onScrollFrame } from "@/lib/motion/scroll";

export function Footer() {
  const { t, lang } = useLang();
  const dir = lang === "ar" ? "rtl" : "ltr";
  const smooth = useSmoothScroll();
  const tcRef = useRef<HTMLSpanElement | null>(null);
  const year = new Date().getFullYear();

  // Runtime timecode follows scroll progress.
  useEffect(
    () =>
      onScrollFrame(({ y, max }) => {
        const next = tc((max > 0 ? y / max : 0) * 252);
        if (tcRef.current && tcRef.current.textContent !== next) tcRef.current.textContent = next;
      }),
    []
  );

  const toTop = () => {
    if (smooth) smooth.scrollTo(0);
    else window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <footer data-footer>
      <div data-foot-wrap>
        <div data-foot-top>
          {/* a logotype: one picture with a name, not text to be read out letter by letter */}
          <div
            role="img"
            aria-label="Kareem Anis"
            data-parallax="-0.08"
            data-parallax-max="28"
            data-foot-word
            data-logotype
          >
            KAREEM
            <br />
            <span data-word="ANIS" />
          </div>
          <button
            data-totop
            data-btn
            data-magnetic
            data-cursor="rewind"
            onClick={toTop}
          >
            <span data-arrow="back">◀◀</span> <span>{t("foot_top")}</span>
          </button>
        </div>
        <div
          data-foot-meta
        >
          <span dir={dir}>© {year} {t("foot_owner")}</span>
          <span>{t("foot_made")}</span>
          <span dir={dir}>
            {t("foot_runtime")} <span dir="ltr" data-foot-tc ref={tcRef}>00:00:00:00</span>
          </span>
        </div>
        <div dir={dir} data-foot-credit>
          {t("foot_credit")}{" "}
          <a href="https://devora.design" target="_blank" rel="noopener noreferrer">
            Devora.design
          </a>
        </div>
      </div>
    </footer>
  );
}
