---
'@mermaid-js/diagram-sequence': patch
'@mermaid-js/language-service-codemirror': patch
'@mermaid-js/language-service-monaco': patch
---

fix: in a sequence diagram, the deactivation shortcut works before a participant whose name starts with `x` (`John-->>-xAlice: hi`), in diagrams and editor highlighting.
