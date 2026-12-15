---
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
'@mermaid-js/diagram-state': patch
---

fix: cap `groupTitlePosition: auto` at four layouts with linear-ish crossing checks, inset side titles inside concurrency-region state composites, and stop warning on an overridden top-level `groupTitlePosition`.
