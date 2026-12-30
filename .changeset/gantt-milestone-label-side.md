---
'@mermaid-js/diagram-gantt': patch
---

Fix gantt milestone label `side` and `anchor` disagreeing with `x` when a milestone has a non-zero span, preventing outside labels from anchoring across the milestone diamond.
