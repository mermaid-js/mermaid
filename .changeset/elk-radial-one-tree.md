---
'@mermaid-js/layout-elk': patch
---

fix: `layout: elk.radial` on a diagram with more than one tree or with a subgraph is drawn with `layered` and warns `ELK_RADIAL_NOT_A_TREE`, instead of drawing nodes on top of each other and subgraph frames away from their nodes (mermaid-js/mermaid#9221).
