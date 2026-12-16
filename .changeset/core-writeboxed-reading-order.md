---
'@mermaid-js/core': patch
---

fix: emit mixed text and inline-box labels (math formulas, icons, inline images) in DOM reading order so screen readers announce inline elements in sequence with their surrounding text.
