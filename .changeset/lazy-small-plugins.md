---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
'mermaid': patch
'@mermaid-js/plugin-hand-drawn': patch
'@mermaid-js/plugin-html-labels': patch
'@mermaid-js/plugin-icons': patch
'@mermaid-js/plugin-interactions': patch
---

feat: add `LazyExtension` loader support and `./loader` entries for `@mermaid-js/plugin-hand-drawn`, `@mermaid-js/plugin-html-labels`, `@mermaid-js/plugin-icons` and `@mermaid-js/plugin-interactions` so plugin bodies load on first use (D909, mermaid-js/mermaid-v13#1712).
