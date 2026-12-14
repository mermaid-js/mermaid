---
'@mermaid-js/core': patch
---

fix: do not report `DIRECTIVE_UNSAFE_KEY` when a directive's JSON argument is discarded (for example due to trailing text, invalid JSON, or an unclosed directive).
