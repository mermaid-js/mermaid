---
'@mermaid-js/diagram-class': patch
---

fix: A class member whose parentheses are all inside square brackets, such as `+ Annotated[str, Doc("name")] filename`, is an attribute, no longer a method with the text after the `)` moved to its return type
