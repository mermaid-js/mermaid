---
'@mermaid-js/core': patch
---

fix: in a swimlane diagram, a subgraph nested in a lane keeps room above its nodes for its title. The title now starts at the left of the subgraph, where no edge runs through it, and a subgraph too narrow for that gets wider (#9277).
