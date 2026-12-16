---
'mermaid': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/mermaid-max': patch
'@mermaid-js/core': patch
'@mermaid-js/language-service': patch
---

fix: the `cdnBase` option of `initialize()` is disabled. Lazy chunks of the CDN ES module builds always load from the folder the entry was loaded from; `cdnBase` is now an unknown config key and has no effect. To use a mirror, load `mermaid.esm.min.mjs` itself from it.
