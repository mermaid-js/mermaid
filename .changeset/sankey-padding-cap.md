---
'@mermaid-js/diagram-sankey': patch
---

fix: cap sankey node padding at half the vertical extent so links no longer collapse to 1 px when `showValues: true` on dense diagrams.
