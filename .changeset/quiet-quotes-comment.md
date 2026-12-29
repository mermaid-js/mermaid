---
'@mermaid-js/core': patch
---

End a plain YAML value at its comment when the value contains a quote, as in `title: Bob's plan # draft`. The comment was drawn as part of the title, or the diagram failed with "Invalid YAML".
