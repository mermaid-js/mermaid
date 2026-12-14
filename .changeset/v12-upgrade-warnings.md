---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/plugin-html-labels': patch
'mermaid': patch
---

Warn once per render (`HTML_NOT_RENDERED`, `MATH_NOT_RENDERED`, `ICON_NOT_RENDERED`) with upgrade guidance when a diagram uses HTML-only labels, TeX math or icons without the corresponding plugin, and surface those warnings in `mermaid.run()`.
