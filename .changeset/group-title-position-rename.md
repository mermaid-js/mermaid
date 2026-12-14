---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/shared': patch
'@mermaid-js/language-service': patch
---

feat: `flowchart.subGraphTitlePosition` is now `flowchart.groupTitlePosition`, and the old name is reported as an unknown key. A new top-level `groupTitlePosition` places every subgraph title too; a subgraph's own `titlePosition` wins over `flowchart.groupTitlePosition`, which wins over the top-level key.
