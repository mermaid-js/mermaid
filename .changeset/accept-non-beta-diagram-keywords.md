---
'@mermaid-js/diagram-cynefin': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-radar': patch
'@mermaid-js/diagram-railroad': patch
'@mermaid-js/diagram-treeview': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/diagram-venn': patch
'@mermaid-js/diagram-wardley': patch
'@mermaid-js/mermaid-base': patch
'@mermaid-js/shared': patch
---

feat: accept bare non-beta diagram keywords (`cynefin`, `radar`, `railroad`, `railroad-ebnf`, `railroad-abnf`, `railroad-peg`, `swimlane`, `treeView`, `usecase`, `venn`, `wardley`) alongside their `-beta` aliases, keeping only `json` and `yaml` in beta (D946).
