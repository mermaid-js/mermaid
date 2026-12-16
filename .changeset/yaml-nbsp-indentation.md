---
'@mermaid-js/core': patch
'@mermaid-js/diagram-json': patch
---

fix: treat only ASCII space, tab and line breaks as YAML blanks so non-breaking spaces and other Unicode spaces in front matter, shape data and YAML diagrams stay literal text as in v12 (#8986).
