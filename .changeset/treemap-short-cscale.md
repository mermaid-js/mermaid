---
'@mermaid-js/diagram-treemap': patch
---

fix: treemap sections past the end of a short `cScale` or `cScaleLabel` list now fall back to the theme's own slot instead of `currentColor`, keeping section fills, leaf fills, strokes, and leaf label inks aligned (#9156).
