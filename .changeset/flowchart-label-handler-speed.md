---
'@mermaid-js/core': patch
---

perf: the label handler does less work per label: a label with nothing to read keeps its text without the break and blank-line passes, and the markdown warning's check makes no match objects. Flowcharts, which read every label through it, render faster. Rendered output is unchanged.
