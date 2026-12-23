"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { loaderSignal } from "@/lib/loaderSignal";

const NoScene = () => null;

// Keeps three.js in its own chunk, requested only when the scene will actually run.
// It is decoration: if the chunk cannot be fetched, render nothing rather than throw.
const Gyroscope = dynamic(
  () =>
    import("./Gyroscope").then(
      (m) => m.Gyroscope,
      () => NoScene
    ),
  { ssr: false }
);

const QUERIES = [
  "(min-width: 1024px)",
  "(pointer: fine)",
  "(prefers-reduced-motion: no-preference)",
];

type Conn = Navigator & { connection?: { saveData?: boolean } };

export function Hero3D() {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if ((navigator as Conn).connection?.saveData) return;
    if (typeof window.WebGL2RenderingContext === "undefined") return;
    const lists = QUERIES.map((q) => window.matchMedia(q));
    const sync = () => setEnabled(lists.every((l) => l.matches));
    sync();
    lists.forEach((l) => l.addEventListener("change", sync));
    return () => lists.forEach((l) => l.removeEventListener("change", sync));
  }, []);

  // Only once the loader has finished and the main thread is quiet.
  useEffect(() => {
    let idle = 0;
    let timer = 0;
    let unsub = () => {};
    const schedule = () => {
      timer = window.setTimeout(() => {
        if ("requestIdleCallback" in window) {
          idle = window.requestIdleCallback(() => setReady(true), { timeout: 2000 });
        } else setReady(true);
      }, 600);
    };
    if (loaderSignal.get()) schedule();
    else unsub = loaderSignal.subscribe(schedule);
    return () => {
      unsub();
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, []);

  return enabled && ready ? <Gyroscope /> : null;
}
