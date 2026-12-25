---
'@mermaid-js/core': patch
---

fix: reject space-separated `rgb()` and `hsl()` colors that have fewer than 3 channels before `/ alpha` or 4 channels without `/`
