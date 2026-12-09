---
'@mermaid-js/core': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/language-service': patch
'mermaid': patch
---

feat: `state.groupTitlePosition` and `agentflow.groupTitlePosition` (and the top-level `groupTitlePosition`) place a composite state or flow title at the `top-left`, `top-center` or `top-right`, or with `auto` where no edge runs through it; a `bottom-…` value is ignored with a warning.
