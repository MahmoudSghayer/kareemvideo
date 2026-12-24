import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LANG_SCRIPT, PENDING } from "@/providers/lang-boot";

// The head script is a string, so it is run here against a stand-in for the page.
function boot(stored: string | null) {
  const attrs = new Set<string>();
  const root = {
    lang: "en",
    dir: "ltr",
    setAttribute: (name: string) => void attrs.add(name),
    removeAttribute: (name: string) => void attrs.delete(name),
    hasAttribute: (name: string) => attrs.has(name),
  };
  const page = new EventTarget();
  const window: Pick<Window, "kaLangNet"> = {};
  new Function("window", "document", "location", "localStorage", "addEventListener", "removeEventListener", LANG_SCRIPT)(
    window,
    { documentElement: root },
    { search: "" },
    { getItem: () => stored },
    page.addEventListener.bind(page),
    page.removeEventListener.bind(page)
  );
  return {
    window,
    root,
    hidden: () => attrs.has(PENDING),
    load: () => page.dispatchEvent(new Event("load")),
  };
}

const wait = (ms: number) => vi.advanceTimersByTime(ms);

describe("the Arabic start-up script", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("does nothing for an English visitor", () => {
    const page = boot(null);
    expect(page.hidden()).toBe(false);
    expect(page.window.kaLangNet).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits 12 s for a page that is still loading, then shows English left to right", () => {
    const page = boot("ar");
    expect(page.root).toMatchObject({ lang: "ar", dir: "rtl" });
    wait(11_999);
    expect(page.hidden()).toBe(true);
    wait(1);
    expect(page.hidden()).toBe(false);
    expect(page.root).toMatchObject({ lang: "en", dir: "ltr" });
  });

  it("gives up 8 s after load when nothing took over", () => {
    const page = boot("ar");
    wait(1000);
    page.load();
    wait(7999);
    expect(page.hidden()).toBe(true);
    wait(1);
    expect(page.hidden()).toBe(false);
  });

  it("waits 15 s once the app has taken over, whether load came before or after", () => {
    for (const loadFirst of [true, false]) {
      const page = boot("ar");
      if (loadFirst) page.load();
      page.window.kaLangNet?.takeOver();
      if (!loadFirst) page.load();
      wait(14_999);
      expect(page.hidden()).toBe(true);
      wait(1);
      expect(page.hidden()).toBe(false);
    }
  });

  it("leaves no timer behind once Arabic is in", () => {
    const page = boot("ar");
    page.load();
    page.window.kaLangNet?.takeOver();
    page.window.kaLangNet?.done();
    page.load();
    expect(vi.getTimerCount()).toBe(0);
  });
});
