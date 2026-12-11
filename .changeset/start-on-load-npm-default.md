---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
'mermaid': patch
'@mermaid-js/language-service': patch
---

feat: make `startOnLoad` default to `false` in npm entries so importing `mermaid` registers no `load` listener, while keeping `startOnLoad: true` by default in the CDN builds (D911); bundled apps opt in with `initialize({ startOnLoad: true })` or call `run()`.
