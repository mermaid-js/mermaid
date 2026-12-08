---
'@mermaid-js/shared': patch
'@mermaid-js/language-service-codemirror': patch
'@mermaid-js/language-service-monaco': patch
---

fix: `\"` in a double-quoted `@{ … }` value (`a@{ label: "a \"x={y}\" b" }`) is an escaped quote, so a `}` after it no longer ends the node metadata early in flowchart and agentflow; v12 ended the value at that quote.
