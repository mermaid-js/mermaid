---
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/core': patch
'@mermaid-js/language-service': patch
---

fix: `flowchart.subGraphTitleMargin.top` moves each subgraph title at the top of its frame down again, as in v12.4.1, and `subGraphTitleMargin.bottom` is documented as having no effect, as in v12.4.1 (mermaid-js/mermaid#9222).
