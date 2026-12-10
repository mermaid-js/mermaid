---
'@mermaid-js/diagram-treemap': patch
---

fix: a treemap leaf's label and value are drawn in a colour that can be read on that leaf. In `redux-dark` some leaf labels were black on a near-black leaf, and in `default` and `neutral` some were white on a pale one. A leaf under the root takes the new theme variable `treemapLeafLabelColor`, and a leaf inside a section takes `cScaleLeafLabel<n>`, which is black or white where the theme's label colour is too faint on that section's colour. `themeVariables.cScaleLabel<n>` no longer colours leaf text; set `treemapLeafLabelColor` (mermaid-js/mermaid-v13#1662).
