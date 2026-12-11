---
'@mermaid-js/diagram-treemap': patch
---

fix: keep the full d3-format specifier after `$` in `treemap.valueFormat` when it contains a comma, so formats like `$,.0f` and `$,.2f` render fixed-point numbers instead of scientific notation (#9106, D900).
