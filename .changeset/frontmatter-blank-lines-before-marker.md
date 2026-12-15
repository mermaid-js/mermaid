---
'@mermaid-js/core': patch
---

Treat blank lines between an opening `---` front-matter fence and a second `---` marker as empty when another closing fence follows, applying the front-matter config as in v12 (#9231).
