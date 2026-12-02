---
'@mermaid-js/core': patch
---

fix: front matter opened with an indented `---` and closed with a `---` at column 0 no longer fails with `UNCLOSED_FRONT_MATTER`; the block is ignored with a `FRONT_MATTER_IGNORED` warning and the diagram is drawn, as v12 drew it.
