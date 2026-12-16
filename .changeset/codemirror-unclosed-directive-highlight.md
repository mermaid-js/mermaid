---
'@mermaid-js/language-service-codemirror': patch
---

fix: CodeMirror highlights a `%%{` directive that nothing closes the way the parser reads it: up to the word after its name, or else to the end of the text, instead of colouring it as node text.
