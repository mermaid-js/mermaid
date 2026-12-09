---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/shared': patch
'@mermaid-js/language-service': patch
'mermaid': patch
---

feat: `groupTitlePosition: auto` (also `flowchart.groupTitlePosition` and `id@{ titlePosition: auto }`) places a flowchart subgraph title where no edge runs through it: at the top left, else the top centre, the top right or the bottom centre, without changing the size of any node or subgraph.
