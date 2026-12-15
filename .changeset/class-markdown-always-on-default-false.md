---
'@mermaid-js/core': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/language-service': patch
---

Revert `class.markdownAlwaysOn` default to `false` so private class members written with a space (`- String id`) are drawn as visibility markers rather than Markdown bullet list items (D938).
