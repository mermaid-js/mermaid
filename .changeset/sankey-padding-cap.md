---
'@mermaid-js/diagram-sankey': patch
---

fix: cap sankey node padding at half the vertical extent so padding cannot consume the full diagram height and drive link widths to 0 when `showValues: true` on dense diagrams (subpixel links still draw at the 1 px minimum regardless of `showValues`).
