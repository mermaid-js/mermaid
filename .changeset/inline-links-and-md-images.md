---
'@mermaid-js/core': minor
'@mermaid-js/diagram-treeview': minor
'@mermaid-js/shared': minor
'mermaid': minor
---

feat: add SVG-native inline links (`<a>` and Markdown `[text](url)`) and Markdown images (`![alt](url)`, gated by `imageLabels: true`) across common labels. Plain-label `<a href="…">` previously drawn as literal text (D801) now renders as SVG links, and `treeView` now passes `ctx.inline` through label layout.
