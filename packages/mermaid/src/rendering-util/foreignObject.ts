/**
 * Re-attach a resized html-label `<foreignObject>` so the browser recomputes its
 * box on the next geometry read.
 *
 * WebView2 156 (Chromium/Blink) keeps returning the pre-change box from
 * `getBBox()` on a `<foreignObject>` whose `width`/`height` were just changed,
 * until the element is re-inserted into the tree. Mermaid sizes html labels
 * here and then synchronously reads `svg.getBBox()` (for the viewBox) and the
 * node box (for layout); a stale box inflates both the viewBox and node sizes.
 *
 * The helper only writes the `width`/`height` attributes (without a unit, matching
 * the existing call sites) and re-attaches the element in place, preserving DOM and
 * paint order. It never measures, never calls `getBBox()` and never touches
 * `style`. Elements that are not a `<foreignObject>` (for example SVG `<text>`
 * on the non-html label path) are left untouched, so callers may invoke it
 * unconditionally after their size writes.
 */
export function setForeignObjectSize(
  fo: Element | null | undefined,
  width: number,
  height: number
): void {
  if (!fo || fo.localName !== 'foreignObject') {
    return;
  }
  fo.setAttribute('width', String(width));
  fo.setAttribute('height', String(height));

  const parent = fo.parentNode;
  if (parent) {
    const nextSibling = fo.nextSibling;
    parent.removeChild(fo);
    parent.insertBefore(fo, nextSibling);
  }
}
