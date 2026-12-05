---
'@mermaid-js/language-service': patch
'@mermaid-js/language-server': patch
'@mermaid-js/language-service-codemirror': patch
'@mermaid-js/language-service-monaco': patch
---

feat: the language service loads the JSON diagram facet from `@mermaid-js/diagram-json` (an optional peer), so `json` documents get diagnostics, folding of objects and arrays, semantic tokens, hover and completion for the header and for `true`, `false` and `null`; CodeMirror and Monaco get first-paint highlighting for it, each a lazily loaded file of its own.
