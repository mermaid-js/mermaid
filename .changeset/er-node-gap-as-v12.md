---
'@mermaid-js/diagram-er': patch
---

fix: ER entities on one rank are 40 px apart again, as v12 drew them, so ER diagrams are no longer up to 1.6 times wider than in v12; an `er.nodeSpacing` other than the default 140 still sets the gap.
