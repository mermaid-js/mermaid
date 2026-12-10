---
'mermaid': patch
'@mermaid-js/core': patch
'@mermaid-js/plugin-autoload': patch
'@mermaid-js/plugin-hand-drawn': patch
'@mermaid-js/plugin-html-labels': patch
'@mermaid-js/plugin-icons': patch
'@mermaid-js/plugin-interactions': patch
'@mermaid-js/plugin-math': patch
'@mermaid-js/layout-elk': patch
'@mermaid-js/layout-tidy-tree': patch
---

feat: breaking: register extensions and layouts with the new `registerPlugins`, which takes plugins of every kind in one call (`registerPlugins([box, math, elkLayouts])`); `registerExternalDiagrams` now takes diagrams only, as in v12, and throws a `TypeError` naming `registerPlugins` for anything else (D908). Plugins can carry `kind: 'diagram' | 'extension' | 'layout'` (`defineDiagram` and `defineExtension` from `@mermaid-js/core` add it), and a diagram that lacks its detector now throws instead of registering as an extension that never runs.
