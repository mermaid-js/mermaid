---
'@mermaid-js/layout-elk': patch
---

fix: under ELK, fan-in arrowhead spreading counts source arrowheads (such as `<-->` edges) and ignores open links (`---`) without arrowheads (mermaid-js/mermaid-v13#1642)
