---
'mermaid': patch
---

fix: re-attach resized html-label `foreignObject` elements so `getBBox()` returns the updated box in WebView2

In WebView2 156 (Chromium/Blink), an html-label `foreignObject` keeps returning its pre-resize box from `getBBox()` / `getBoundingClientRect()` until it is re-inserted into the DOM. Mermaid sizes these labels and then synchronously reads `svg.getBBox()` for the viewBox and the node box for layout, so a stale box inflates both the viewBox and the node sizes. A new `rendering-util/foreignObject.ts` helper, `setForeignObjectSize(fo, width, height)`, writes the size and re-attaches the element in place, and is now called after the final size write at every html-label site (node, edge, terminal, cluster, swimlane, class and sequence labels).
