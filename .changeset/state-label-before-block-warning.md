---
'@mermaid-js/diagram-state': patch
---

fix: the warning on `state s4 : Filling` followed by a `{` now says that the block goes to a composite state named `Filling`, not to `s4`, and suggests `state "Filling" as s4 {`; the diagram is drawn as before, as in v12 (mermaid-js/mermaid#4061).
