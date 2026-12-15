---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
'mermaid': patch
'@mermaid-js/language-service': patch
---

Make `startOnLoad` default to `false` in npm imports so importing `mermaid` registers no page `load` listener, while keeping `startOnLoad: true` by default in CDN builds.
