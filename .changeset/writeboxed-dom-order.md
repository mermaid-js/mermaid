---
'@mermaid-js/core': patch
---

fix(core): emit text runs and inline boxes in DOM reading order in `writeBoxed` so assistive technology reads mixed text and inline-box labels (math, icons, inline images) in order (#9293).
