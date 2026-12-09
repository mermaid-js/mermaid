---
'@mermaid-js/diagram-treemap': patch
---

fix: a treemap leaf's label and value are drawn in one colour that can be read on every leaf, the new theme variable `treemapLeafLabelColor`. In `redux-dark` some leaf labels were black on a near-black leaf, and in `default` and `neutral` some were white on a pale one. `themeVariables.cScaleLabel<n>` no longer colours leaf text; set `treemapLeafLabelColor` (mermaid-js/mermaid-v13#1662).
