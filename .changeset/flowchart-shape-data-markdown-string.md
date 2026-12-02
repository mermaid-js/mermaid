---
'mermaid': patch
---

fix: flowchart nodes now treat a backtick-wrapped `label` in `@{ }` shape data as a markdown string, as `A["`text`"]` does, instead of showing the backticks or dropping the text
