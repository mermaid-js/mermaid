import type { SVG } from '../diagram-api/types.js';

/**
 * Re-insert the root `<svg>` in place so the browser recomputes its box before
 * `getBBox()` is read.
 *
 * WebView2 156 (Chromium/Blink) keeps returning a stale aggregate box from
 * `getBBox()` on the root `<svg>` after html-label `<foreignObject>` elements
 * were resized and re-attached: the SVG box is not invalidated until the SVG
 * itself is re-inserted. Mermaid reads `svg.getBBox()` once, synchronously, to
 * build the viewBox in `setupViewPortForSVG` and `setupGraphViewbox`; a stale
 * box yields a viewBox that clips the diagram on the right and bottom.
 *
 * The helper only re-attaches the element at its current position
 * (`removeChild` + `insertBefore(nextSibling)`). It never measures, never sets
 * attributes and never changes DOM order. If the SVG has no parent, it does
 * nothing.
 */
export const refreshSvgBBox = (svg: SVG): void => {
  const node = svg.node();
  const parent = node?.parentNode;
  if (!node || !parent) {
    return;
  }
  const nextSibling = node.nextSibling;
  parent.removeChild(node);
  parent.insertBefore(node, nextSibling);
};
