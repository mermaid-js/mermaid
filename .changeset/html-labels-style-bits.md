---
'@mermaid-js/core': patch
'@mermaid-js/plugin-html-labels': patch
---

fix: forward base text `StyleBits` (`bold`, `italic`, `underline`, `strike`, `mono`) to whole-label providers so `@mermaid-js/plugin-html-labels` preserves bold/italic styling on diagram labels such as requirement node names and `classDef` text styles (#9369).
