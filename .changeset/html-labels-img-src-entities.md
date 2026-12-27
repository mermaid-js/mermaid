---
'@mermaid-js/core': patch
'@mermaid-js/plugin-html-labels': patch
---

Preserve image URL query parameters such as `&copy=` and `&region=` when `plugin-html-labels` preloads `<img>` sources using HTML attribute entity rules.
