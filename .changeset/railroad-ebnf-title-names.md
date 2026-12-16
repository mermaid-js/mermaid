---
'@mermaid-js/diagram-railroad': patch
---

fix: in EBNF railroad diagrams, a non-terminal whose name starts with `title` (such as `title` or `titles`) can be used in a rule and defined as a rule; a leading `title` line is still the diagram title.
