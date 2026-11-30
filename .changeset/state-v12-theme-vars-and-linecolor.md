---
'@mermaid-js/core': patch
'@mermaid-js/diagram-state': patch
---

fix: honour v12 state theme variables `transitionColor`, `transitionLabelColor` and `stateBkg`, and let `lineColor` override both transition lines and arrowheads together in every theme.
