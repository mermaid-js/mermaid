---
'@mermaid-js/diagram-json': patch
'@mermaid-js/plugin-interactions': patch
'@mermaid-js/shared': patch
'@mermaid-js/diagram-er': patch
'@mermaid-js/diagram-xychart': patch
'@mermaid-js/diagram-requirement': patch
'@mermaid-js/diagram-sequence': patch
---

JSON diagrams take `accTitle` and `accDescr`, reject a header with no JSON value, warn when a fold names an empty object or array, and get the `jsonHeaderTextColor` theme variable; the fold toggle no longer binds a repeated key's later rows.
