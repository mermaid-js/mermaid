---
'@mermaid-js/diagram-kanban': patch
---

fix: redefining or reusing a kanban column id merges into the existing column in place, updating its title and appending its cards in order instead of creating a duplicate column (D850, #1297).
