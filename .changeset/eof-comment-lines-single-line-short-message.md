---
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
---

An error at the end of the text is now reported on the last line of the diagram, not on a `%%` comment line after it, and `MermaidError.shortMessage` is one line even when the message quotes a line break from the source
