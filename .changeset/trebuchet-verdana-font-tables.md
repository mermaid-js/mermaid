---
'@mermaid-js/core': patch
'mermaid': patch
---

The Trebuchet MS and Verdana metric tables are no longer built in: under Node or `deterministic: true`, pass `mermaid/fonts/trebuchet-ms.json` or `mermaid/fonts/verdana.json` in `fontTables` to measure those fonts, which otherwise measure as Arial.
