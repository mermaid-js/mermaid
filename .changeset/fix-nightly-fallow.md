---
'@mermaid-js/core': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-json': patch
'@mermaid-js/plugin-interactions': patch
'@mermaid-js/shared': patch
---

Deduplicate shared JSON fold-path helpers and agentflow/flowchart layout and edge-routing helpers to clear nightly fallow duplication checks; behaviour and rendered output are unchanged.
