---
'@mermaid-js/core': patch
'@mermaid-js/plugin-interactions': patch
'@mermaid-js/diagram-pie': patch
---

feat: support interactive pie `highlightSlice: hover` via `@mermaid-js/plugin-interactions` and `'hover'` extension claim, suppressing `PIE_HOVER_IGNORED` when claimed while keeping core SVG inert (D811, #1201).
