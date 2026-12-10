---
'@mermaid-js/diagram-c4': patch
---

fix: a C4 diagram with an empty `%%` comment line before its header draws again, as in v12, instead of failing with a syntax error at the comment's line break (mermaid-js/mermaid-v13#1697).
