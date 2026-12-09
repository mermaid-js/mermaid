---
'@mermaid-js/core': patch
---

fix: front matter that starts with two `---` lines and ends at a third is read to the third, as in v12, so its `config` and `title` apply; such a diagram no longer fails with "No diagram type detected".
