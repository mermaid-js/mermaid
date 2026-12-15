---
'@mermaid-js/core': patch
'@mermaid-js/plugin-math': patch
---

fix: math formulas now carry `role="math"` and an `aria-label` with their TeX source so screen readers can reach them, and fallback `<text>` glyphs inside a formula are marked `aria-hidden="true"`.
