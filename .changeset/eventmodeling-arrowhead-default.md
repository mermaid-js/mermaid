---
'@mermaid-js/diagram-eventmodeling': patch
---

fix: event modeling `emArrowhead` now defaults to `emRelationStroke` when unset so overriding relation stroke colour also recolours arrowheads; explicit `emArrowhead` overrides still win.
