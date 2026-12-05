---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
'mermaid': patch
---

perf: a flowchart with many nested, titled subgraphs lays out faster: a group title reads only the pieces of a route that reach its band. The flowchart parser chunk is 168 B smaller (gzip). Rendered output is unchanged.
