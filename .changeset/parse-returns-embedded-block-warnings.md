---
'@mermaid-js/mermaid-base': patch
---

`parse()` now returns the parse warnings of diagrams embedded in a `mermaid id { … }` block, placed in the whole text, as `render()` does
