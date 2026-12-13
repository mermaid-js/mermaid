---
'@mermaid-js/core': patch
'mermaid': patch
---

fix: a swimlane edge no longer ends inside the box it points at. The router could run a route on through the box of its target, or start it inside the box of its source, so the arrowhead was painted over by the box. Each end is now cut where the route first meets the box. Ends at shapes that draw less than their box (circles, diamonds, rounded rectangles), self-loops, edges to lanes and slanted segments are left as they are.
