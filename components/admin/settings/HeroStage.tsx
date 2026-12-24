"use client";

// A small piece of the home page's hero, showing the picture as chosen.
import { useState } from "react";
import { HeroPortrait } from "@/components/hero/HeroPortrait";
import { cx } from "@/lib/admin/cx";
import type { HeroVisual, PublicHeroPicture } from "@/lib/content/types";

export function HeroStage({ visual, picture }: { visual: HeroVisual; picture: PublicHeroPicture | null }) {
  // The address that would not load, so that another picture starts afresh.
  const [failed, setFailed] = useState("");
  return (
    <figure className="m-0 flex flex-col gap-2.5">
      <div className="relative aspect-[4/5] overflow-hidden rounded-[28px] bg-[#08090C] sm:aspect-[16/10]">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(60%_60%_at_12%_95%,rgba(255,106,44,.22),transparent_70%),radial-gradient(50%_55%_at_90%_5%,rgba(51,207,214,.18),transparent_70%)]" />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.05)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(circle_at_60%_50%,#000,transparent_75%)]"
        />
        <div aria-hidden="true" className="absolute left-[6%] top-[9%] font-anton text-[clamp(26px,4.4vw,52px)] uppercase leading-[.95] text-ink/90 sm:top-1/2 sm:-translate-y-1/2">
          Every
          <br />
          frame
        </div>
        {visual === "rings" ? (
          <div role="img" aria-label="The 3D rings" className="absolute bottom-[14%] right-[10%] aspect-square w-[52%] sm:bottom-auto sm:top-[16%] sm:w-[40%]">
            <span className="absolute inset-0 rounded-full border-[6px] border-orange/70 [transform:rotateX(68deg)]" />
            <span className="absolute inset-[10%] rounded-full border-[5px] border-teal/70 [transform:rotateY(64deg)]" />
            <span className="absolute inset-[24%] rounded-full border-4 border-ink/60 [transform:rotate(35deg)_rotateX(60deg)]" />
          </div>
        ) : (
          // As wide as keeps the 13:16 box inside the stage; it brings its own light and rings.
          <div key={picture?.url ?? "built-in"} onError={() => setFailed(picture?.url ?? "built-in")} className={cx("absolute bottom-0 right-0 w-[86%] sm:right-[3%] sm:w-[49%]", failed === (picture?.url ?? "built-in") && "[&_img]:invisible")}>
            <HeroPortrait picture={picture} alt={picture ? "Your picture, as the hero shows it" : "The built-in picture, as the hero shows it"} variant="preview" />
          </div>
        )}
        {visual === "picture" && failed === (picture?.url ?? "built-in") && (
          <p role="status" className="absolute inset-x-4 bottom-4 m-0 rounded-2xl bg-[#08090C]/90 px-4 py-3 text-[13px] text-[#FFC15C]">
            {picture
              ? "Your picture could not be loaded. If reloading the page does not bring it back, its file is no longer in storage: Replace (upload it again) or Remove puts it right. Until then the home page shows the built-in picture."
              : "The built-in picture could not be loaded for this preview. Reload the page to try again."}
          </p>
        )}
      </div>
      <figcaption className="font-mono text-[11px] uppercase tracking-[.2em] text-mono">Preview</figcaption>
    </figure>
  );
}
