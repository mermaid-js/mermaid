---
'mermaid': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/core': patch
---

fix: the placeholder SVG drawn for a diagram that failed to load now carries the explicit render `id` on its root `<svg>`, like a normal render
