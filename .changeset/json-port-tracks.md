---
'@mermaid-js/core': patch
---

fix: stepped edges that leave from edge ports no longer share a track in `layered`, so two routes from different rows never run along one line.
