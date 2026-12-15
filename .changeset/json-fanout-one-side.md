---
'@mermaid-js/core': patch
---

fix: in `layered`, the edges that leave one port (a JSON array of objects fanning out) take one side of the box together, and a route between two edge ports that is nearly straight is drawn square.
