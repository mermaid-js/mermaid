---
'@mermaid-js/layout-grid': patch
'@mermaid-js/core': patch
'@mermaid-js/language-service': patch
'mermaid': patch
---

feat: first release of `@mermaid-js/layout-grid` — move the `grid` layout engine out of `@mermaid-js/core` into its own optional layout plugin with a `grid` config fragment and `GRID_NOT_INSTALLED` fallback on plain `mermaid` (mermaid-js/mermaid-v13#1711).
