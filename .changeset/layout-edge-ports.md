---
'@mermaid-js/core': patch
'mermaid': patch
---

feat: an edge end in the layout contract can sit at a point on a side of its box (`LayoutEdge.ports`, offset and side or `facing`); `layered` orders a node's children by their ports so the edges of a tree do not cross, and other engines draw the end from the box with one `LAYOUT_PORT_IGNORED` warning.
