---
'@mermaid-js/layout-elk': patch
---

fix(elk): a self-transition on a composite state no longer fails with "NEdge must have a source and target NNode specified" under NETWORK_SIMPLEX node placement (the `depthFirst` and `modelOrder` presets too). Ported from mermaid-js/mermaid#8882.
