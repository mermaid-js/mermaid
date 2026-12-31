---
'@mermaid-js/core': patch
'@mermaid-js/mermaid-base': patch
---

Allow `LazyDiagram.loader` and `LazyDescriptor.loader` to type modules exporting the diagram plugin as `default`, matching the runtime loader and `LayoutLoader.loader`.
