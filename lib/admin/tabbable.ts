/** Reachable with Tab: rendered and not taken out of the order with tabindex="-1". */
export const isTabbable = (el: { tabIndex: number; offsetParent: unknown }): boolean =>
  el.tabIndex >= 0 && el.offsetParent !== null;
