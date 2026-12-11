---
'@mermaid-js/core': patch
---

fix: in a `swimlane` diagram, the step that removes crossings no longer moves an edge onto a longer route only to save a bend. Such a move could end with a neighbouring edge drawn round the whole diagram.
