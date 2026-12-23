// One passive scroll listener and one rAF for every scroll-linked effect on the page.
export type ScrollFrame = { y: number; max: number; vh: number };
type Sub = (frame: ScrollFrame) => void;

const subs = new Set<Sub>();
let raf = 0;
let teardown: (() => void) | null = null;

function read(): ScrollFrame {
  const vh = window.innerHeight;
  return { y: window.scrollY, max: document.documentElement.scrollHeight - vh, vh };
}

function flush() {
  raf = 0;
  const frame = read();
  subs.forEach((s) => s(frame));
}

function schedule() {
  if (!raf) raf = requestAnimationFrame(flush);
}

export function onScrollFrame(sub: Sub): () => void {
  if (!teardown) {
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    // Route changes and late content change the document height without a scroll event.
    const ro = new ResizeObserver(schedule);
    ro.observe(document.body);
    teardown = () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ro.disconnect();
    };
  }
  subs.add(sub);
  sub(read());

  return () => {
    subs.delete(sub);
    if (subs.size) return;
    cancelAnimationFrame(raf);
    raf = 0;
    teardown?.();
    teardown = null;
  };
}
