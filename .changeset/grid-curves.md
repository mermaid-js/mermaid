---
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-agentflow': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/diagram-er': patch
'@mermaid-js/diagram-requirement': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/diagram-mindmap': patch
'@mermaid-js/diagram-json': patch
---

feat: `layout: grid` draws its edges as in v12: `grid.curve` (default `rounded`) and `grid.edgeCornerRadius` (default 5) apply to every edge of every graph diagram under grid, and crossings get arcs by default (`grid.lineHops`: `arc`, `gap` or `false`; a top-level `lineHops: false` still turns them off). An unknown `grid.curve` draws `rounded` and warns `CURVE_UNKNOWN`.
