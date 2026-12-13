---
'@mermaid-js/core': patch
'mermaid': patch
---

fix: a swimlane edge label no longer sits on a bend of its edge. It used to land on the short stub before the first bend, over the rounded corner, so it was hard to tell which line it belonged to. A label now keeps the reach of a rounded corner off every bend and goes on a leg long enough to hold it; when no leg is, it stays where it was.
