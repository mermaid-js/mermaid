---
'@mermaid-js/diagram-block': patch
---

fix: the same ids placed in two groups are distinct blocks, so each group renders its own; an edge end, a `class` or a `style` still names the first block of that id. A placement merges into the first block when it is a composite.
