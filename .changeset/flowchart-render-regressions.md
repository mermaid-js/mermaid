---
'@mermaid-js/core': patch
---

perf: flowcharts render faster again after the label handler, group-title and line-break changes of late November. A label with nothing to read keeps its text without the break and blank-line passes, the markdown warning's check makes no match objects, a group title looks for a free place only when a route crosses it, and the line-break scan checks for an em dash first. Rendered output is unchanged.
