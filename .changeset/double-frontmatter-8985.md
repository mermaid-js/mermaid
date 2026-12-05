---
'@mermaid-js/core': patch
---

fix: a second front-matter block directly after the first is ignored, as in v12, so the diagram is detected and the first block's title and config still apply.
