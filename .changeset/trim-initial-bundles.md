---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/plugin-math': patch
'@mermaid-js/plugin-interactions': patch
'@mermaid-js/shared': patch
'@mermaid-js/diagram-usecase': patch
---

Reduce the initial download of Mermaid and Mermaid Max by over 10 KiB gzipped by loading label parsing and styling with the diagrams that use them.
