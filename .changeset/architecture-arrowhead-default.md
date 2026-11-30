---
'@mermaid-js/diagram-architecture': patch
---

fix: architecture `archEdgeArrowColor` now defaults to `archEdgeColor` when unset so overriding edge colour also recolours arrowheads; explicit `archEdgeArrowColor` overrides still win (D813, #1206).
