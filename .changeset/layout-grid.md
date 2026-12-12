---
'@mermaid-js/layout-grid': patch
'@mermaid-js/core': patch
'@mermaid-js/language-service': patch
'mermaid': patch
---

feat: first release of `@mermaid-js/layout-grid` — moves the `grid` layout engine out of `@mermaid-js/core` into an optional layout package with a `GRID_NOT_INSTALLED` fallback when unregistered.
