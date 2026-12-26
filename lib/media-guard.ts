// What the "protect pictures and videos" setting acts on. A deterrent only: a screen can be captured.

export const GUARDED_MEDIA = "img, video, picture, canvas, [data-guard]";
const FIELDS = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

const isAdmin = (path: string) => path === "/admin" || path.startsWith("/admin/");

/** True for a picture or video on a public page. Text, links and form fields are left alone. */
export function guardsTarget(target: Pick<Element, "closest">, path: string): boolean {
  return !isAdmin(path) && !target.closest(FIELDS) && target.closest(GUARDED_MEDIA) !== null;
}

/** True for a bare layer lying over a picture: nothing to read in it and no link to open. */
export function coversMedia(
  target: Pick<Element, "closest" | "textContent">,
  below: readonly Pick<Element, "closest">[],
  path: string,
): boolean {
  if (isAdmin(path) || target.textContent?.trim() || target.closest(`a[href], ${FIELDS}`)) return false;
  return below.some((element) => element.closest(GUARDED_MEDIA) !== null);
}
