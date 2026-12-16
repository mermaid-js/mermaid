---
'@mermaid-js/diagram-json': patch
'mermaid': patch
'@mermaid-js/language-service': patch
---

feat: `mermaid` renders YAML diagrams (`yaml`, `yaml-beta`) by lowering nested mappings, sequences and scalars into JSON diagrams, with `YAML_SYNTAX` and `JSON_PARSE` error diagnostics at source positions.
