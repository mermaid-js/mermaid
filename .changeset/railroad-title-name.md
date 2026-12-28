---
'@mermaid-js/diagram-railroad': patch
---

fix: in a railroad diagram, `title` and names that start with it (`titles`, `titleCase`) can be a rule name or a reference after the first `=` (`::=` in EBNF, `<-` in PEG), instead of being read as a `title` line (#9324).
