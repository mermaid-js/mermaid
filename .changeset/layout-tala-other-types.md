---
'@mermaid-js/shared': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-er': patch
'@mermaid-js/diagram-requirement': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-mindmap': patch
'@mermaid-js/diagram-architecture': patch
'@mermaid-js/diagram-flowchart': patch
---

feat: class, state, ER, requirement, use case, agentflow, mindmap and architecture diagrams draw a node that its layout grew (as `layout: tala` does) at the grown size, so edges meet it; architecture with `layout: tala` places the services with TALA and draws the lines from their sides.
