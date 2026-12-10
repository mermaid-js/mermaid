---
'@mermaid-js/core': patch
---

fix: `groupTitlePosition: auto` works the same under every layout engine, ELK, `tree` and `compass` included, and does not lay out again when an engine returns a title's place with only a rounding difference.
