---
'@mermaid-js/core': patch
---

fix(core): treat only YAML space, tab, and line breaks as whitespace in the front-matter YAML reader so non-breaking or full-width spaces stay plain key/value characters
