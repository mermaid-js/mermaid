---
'@mermaid-js/diagram-er': patch
---

fix(er): a `style`, `classDef` or `class` line that ends with spaces or a tab now ends at its line break, instead of reading the next line as more styles. Ported from mermaid-js/mermaid#8742.
