---
'@mermaid-js/shared': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/diagram-er': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-requirement': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/diagram-architecture': patch
'@mermaid-js/diagram-c4': patch
'@mermaid-js/diagram-mindmap': patch
---

feat: pin nodes with the TALA layout: `A@{ x: 40, y: 120 }` in a flowchart or agentflow node, and `tala.pins: { A: { x: 40, y: 120 } }` in the config of any graph diagram. A value that is not an integer warns `PIN_INVALID`, an unknown id `PIN_UNKNOWN_NODE` (D784).
