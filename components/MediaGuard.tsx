"use client";

import { useEffect } from "react";
import { coversMedia, guardsTarget } from "@/lib/media-guard";

/** Keeps right-click, long-press and drag off the public site's pictures and videos. */
export function MediaGuard() {
  useEffect(() => {
    const onMenu = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      const path = window.location.pathname;
      // The menu key has no pointer, so it keeps working on whatever has focus.
      const pointed = e.button === 2 || (e as PointerEvent).pointerType === "touch";
      if (guardsTarget(target, path) || (pointed && coversMedia(target, document.elementsFromPoint(e.clientX, e.clientY), path))) {
        e.preventDefault();
      }
    };
    const onDrag = (e: DragEvent) => {
      const node = e.target;
      const target = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
      if (target && guardsTarget(target, window.location.pathname)) e.preventDefault();
    };
    const dressed = new Set<HTMLVideoElement>();
    const dress = () => {
      for (const video of document.querySelectorAll("video")) {
        video.setAttribute("controlslist", "nodownload noremoteplayback");
        video.disablePictureInPicture = true;
        dressed.add(video);
      }
    };
    dress();
    // The viewer adds its video later, outside this subtree.
    const observer = new MutationObserver(dress);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("contextmenu", onMenu);
    document.addEventListener("dragstart", onDrag);
    return () => {
      observer.disconnect();
      document.removeEventListener("contextmenu", onMenu);
      document.removeEventListener("dragstart", onDrag);
      for (const video of dressed) {
        video.removeAttribute("controlslist");
        video.disablePictureInPicture = false;
      }
    };
  }, []);
  return null;
}
