---
'@mermaid-js/core': patch
'mermaid': patch
---

feat: `layout: grid` draws with the new `grid` engine, as in v12: each node and group sits in the row and column its placement names, or the next free cell, with groups as grids of their own; edges are drawn directly at right angles for now.
