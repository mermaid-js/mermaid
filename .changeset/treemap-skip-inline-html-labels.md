---
'@mermaid-js/diagram-treemap': patch
---

fix: do not invoke inline-box or whole-label providers (such as `@mermaid-js/plugin-html-labels`) when laying out treemap labels so treemaps stay SVG without repeated HTML label measurements (#8990)
