---
'@mermaid-js/core': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/plugin-html-labels': patch
---

fix: with HTML labels, an image beside text in a flowchart node, a state, an agentflow vertex, a use case or a use case note is as wide as the label widened to `minNodeWidth` (never wider than `wrappingWidth`), as in v12, not only as wide as the text beside it, and an image narrower than its label is centred like the text (mermaid-js/mermaid#9229).
