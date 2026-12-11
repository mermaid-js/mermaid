---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/plugin-hand-drawn': patch
'@mermaid-js/plugin-html-labels': patch
'@mermaid-js/plugin-icons': patch
'@mermaid-js/plugin-interactions': patch
---

Add lazy extension loading (`LazyExtension` and `./loader` entries) for the hand-drawn, HTML labels, icons and interactions plugins so plugin bodies load only on first use.
