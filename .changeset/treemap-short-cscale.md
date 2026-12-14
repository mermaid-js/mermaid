---
'@mermaid-js/core': patch
'@mermaid-js/diagram-treemap': patch
---

fix: treemap sections past the end of a short `cScale` list now fall back to the theme's own `cScale<n>` slot instead of `currentColor`, keeping section fills, leaf fills, strokes, and leaf label inks aligned (#9156).
