---
'@mermaid-js/diagram-kanban': patch
---

fix: a kanban column's title is drawn in a colour that can be read on the column: the theme's text colour where it reaches 4.5:1 on the column's fill, otherwise black or white. In `redux-dark-color` every title was light grey on a bright column (mermaid-js/mermaid-v13#1663).
