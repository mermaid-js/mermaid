---
'@mermaid-js/core': patch
---

fix: YAML that is one scalar indented with tabs, such as tab-indented text in `@{ … }` shape data, is read as text as v12 read it, instead of failing with `tabs are not allowed for indentation`.
