---
'@mermaid-js/core': patch
---

fix: a `%%{` directive with no closing `}%%` no longer rejects the diagram. It is read as Mermaid 12 read it, taking the word after its name or else the rest of the text, and an `UNCLOSED_DIRECTIVE` warning says so.
