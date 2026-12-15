---
'@mermaid-js/core': patch
---

fix: diagram detection now skips a second front-matter block directly after the first, as in v12, so packet, gitGraph, radar and pie diagrams are found again. The first block's title and config still apply; parser support for the leftover block still varies (flowchart and mindmap reject it).
