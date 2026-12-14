---
'@mermaid-js/core': patch
---

fix: treat blank lines between the opening `---` and a second `---` fence like an empty block when another closing fence follows, applying the front-matter config as in v12 (#9231).
