---
'@mermaid-js/core': patch
'@mermaid-js/diagram-er': patch
---

fix: `grid.placements` names an ER subgraph by the id its author wrote, rejects a `null` row or column as v12 does, and a `grid` config that is not a map no longer warns about its characters
