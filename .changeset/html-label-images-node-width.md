---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/plugin-html-labels': patch
---

fix: with HTML labels, an image beside text in a flowchart node or a state is as wide as the label widened to `minNodeWidth`, as in v12, not only as wide as the text beside it, and an image narrower than its label is centred like the text (mermaid-js/mermaid-v13#1726).
