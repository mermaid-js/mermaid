---
'@mermaid-js/diagram-c4': patch
---

fix: legacy C4 boundaries styled with `$bgColor` now pick a high-contrast header ink (>= 4.5:1 WCAG AA) against their fill across dark and light themes instead of keeping `c4BoundaryColor` when it clashes.
