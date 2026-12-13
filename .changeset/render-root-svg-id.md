---
'mermaid': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
---

fix: `render(id, text)` and `renderSync(text, { id })` write the id on the root `<svg>` again, as v12 did. A render without an id still has no root id, and an embedded diagram's nested `<svg>` never gets one.
