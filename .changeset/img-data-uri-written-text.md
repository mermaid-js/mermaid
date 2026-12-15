---
'@mermaid-js/core': patch
---

fix: a label with an `<img src='data:…'>` drawn as written text, without `imageLabels` or the HTML labels plugin, now shows the data URI shortened to its media type (`data:image/png;base64,…`), so the node no longer grows as wide as the whole URI (mermaid-js/mermaid#9282).
