---
'@mermaid-js/diagram-json': patch
'@mermaid-js/plugin-interactions': patch
---

JSON diagrams take `accTitle` and `accDescr`, reject a header with no JSON value, warn when a fold names an empty object or array, and get the `jsonHeaderTextColor` theme variable; the fold toggle no longer binds a repeated key's later rows.
