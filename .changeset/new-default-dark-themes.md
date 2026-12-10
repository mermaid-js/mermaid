---
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-block': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/diagram-er': patch
'@mermaid-js/diagram-eventmodeling': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-gantt': patch
'@mermaid-js/diagram-pie': patch
'@mermaid-js/diagram-requirement': patch
'@mermaid-js/diagram-sequence': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-timeline': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/diagram-venn': patch
'@mermaid-js/language-service': patch
'mermaid': patch
---

Replace the `default` and `dark` themes with the new v13 light and dark theme pair, make `default` the default theme for all diagram types (and `auto` resolve to `default` / `dark`), and add `clusterBkgArray`, `clusterBorderArray`, `rectRadius`, `clusterRadius`, and `mutedTextColor` theme variables (D907, mermaid-js/mermaid#9157).
