---
'@mermaid-js/diagram-state': patch
'@mermaid-js/core': patch
---

fix: under `layout: grid`, a composite state keeps its place among the states in document order, as in v12, instead of coming before every plain state.
