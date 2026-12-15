---
'@mermaid-js/diagram-xychart': patch
---

fix: XY chart line plots with values outside the axis range are now clipped to the plot area instead of stretching the SVG canvas and shifting the title and plot down.
