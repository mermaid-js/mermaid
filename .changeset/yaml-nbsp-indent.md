---
'@mermaid-js/core': patch
---

fix: a front matter line indented with a non-breaking space or another Unicode space is read as v12 read it, with the space as part of the key, instead of failing with `can not read a block mapping entry`.
