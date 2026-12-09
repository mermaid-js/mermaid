---
'@mermaid-js/core': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/language-service': patch
'mermaid': patch
---

feat: `state.groupTitlePosition` and `agentflow.groupTitlePosition` (and the top-level `groupTitlePosition`) place a composite state or flow title at the `top-left`, `top-center` or `top-right`, or with `auto` at the first clear top place (or else the one with the fewest edge crossings, best effort); a `bottom-…` value is ignored with a warning.
