---
'@mermaid-js/core': patch
'@mermaid-js/diagram-class': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-gantt': patch
'@mermaid-js/diagram-state': patch
'@mermaid-js/language-service': patch
'@mermaid-js/shared': patch
'mermaid': patch
---

feat: replace `securityLevel` `default`/`strict` with three resolved levels — `loose`, `strict` (new default, matching v12's `http`/`https`/`mailto`/relative links), and `stricter` (relative-only links and external URLs, keeping raster `data:image/*` images).
