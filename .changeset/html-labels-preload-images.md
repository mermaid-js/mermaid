---
'@mermaid-js/core': patch
'mermaid': patch
'@mermaid-js/plugin-html-labels': patch
---

fix: preload `<img>` sources in HTML labels before measuring and size unstyled label images so images and text are not clipped on first render (#1577, D858).
