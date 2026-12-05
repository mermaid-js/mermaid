---
'@mermaid-js/diagram-xychart': patch
---

fix: xychart reads `vertical` and `horizontal` as the orientation only right after the `xychart` keyword, so titles, axis titles, categories and plot names can contain them
