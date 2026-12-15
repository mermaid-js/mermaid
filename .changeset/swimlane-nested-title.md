---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
---

fix: in a swimlane diagram, a subgraph nested in a lane keeps room above its nodes for its title, and an edge coming into the subgraph stops at the title instead of crossing it. The title no longer overlaps the subgraph's first node or the arrowhead of an incoming edge (#9277).
