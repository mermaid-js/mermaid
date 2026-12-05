---
'mermaid': patch
'@mermaid-js/plugin-autoload': patch
---

Breaking: plugins are no longer discovered; register them with `registerExternalDiagrams` or use `@mermaid-js/plugin-autoload` (D585).
