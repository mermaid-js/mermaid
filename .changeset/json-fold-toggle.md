---
'@mermaid-js/plugin-interactions': patch
'@mermaid-js/core': patch
'mermaid': patch
'@mermaid-js/diagram-json': patch
---

With the interactions plugin, a click on a JSON diagram's summary row or folded item folds or unfolds it and draws the diagram again; `interactions.foldToggle: false` turns it off, and a folded fan-out item stays as a header-only stub.
