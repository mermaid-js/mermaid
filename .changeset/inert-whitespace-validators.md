---
'@mermaid-js/core': patch
---

fix: the inert SVG check now rejects XML-invalid whitespace (form feed, vertical tab, non-breaking space) decoded from character references in `d`, `points`, `viewBox` and `transform` values, instead of letting it slip through the path/number/transform validators.
