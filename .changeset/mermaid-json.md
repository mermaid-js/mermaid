---
'mermaid': patch
'@mermaid-js/core': patch
'@mermaid-js/plugin-autoload': patch
---

feat: `mermaid` renders JSON diagrams as SVG: `json` (or `json-beta`) on a line of its own, then a strict JSON document. A flat object is drawn as one box with a row per key, the keys and values in two aligned columns, values coloured by type through the new `json*` theme variables, and the front-matter `title` as the header. Invalid JSON is one `JSON_PARSE` error at the line and column of the first problem. The new `json` config section has `useMaxWidth`.
