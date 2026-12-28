---
'@mermaid-js/core': patch
---

fix(architecture): a service that two side-by-side services both reach from the same side stays under the one whose edge places it first, as in v12, so the other services keep the cells their edges ask for
