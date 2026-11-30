---
'@mermaid-js/diagram-requirement': patch
---

fix: authored `requirementBackground` and `requirementBorderColor` in `themeVariables` now override the per-kind palette under `redux-color` and `redux-dark-color` (with dividers following `requirementBorderColor`), while per-element `style` and `classDef` declarations keep highest precedence (#1323).
