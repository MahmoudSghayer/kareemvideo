"use client";

import { TransitionLink } from "@/components/transition/TransitionLink";
import { useLang } from "@/providers/LangProvider";

export function NeedTool({ empty = false }: { empty?: boolean }) {
  const { t } = useLang();
  return (
    <div data-dlneed={empty ? "empty" : "card"} data-spot>
      <span data-dllabel>{t("dl_need_eyebrow")}</span>
      <h2 data-dltitle>
        {empty ? (
          t("dl_empty_h")
        ) : (
          <>
            {t("dl_need_h1")}
            <br />
            {t("dl_need_h2")}
          </>
        )}
      </h2>
      <p>{t(empty ? "dl_empty_p" : "dl_need_p")}</p>
      <TransitionLink href="/#contact" data-dlghost data-btn data-magnetic>
        {t("cta_talk")}
      </TransitionLink>
    </div>
  );
}
