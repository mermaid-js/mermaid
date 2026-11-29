---
'mermaid': patch
'@mermaid-js/core': patch
'@mermaid-js/diagram-json': patch
---

JSON diagrams wrap a value wider than the new `json.maxValueWidth` (300 px) onto more lines, draw a swatch before a valid hex colour (three or six hex digits), and warn `JSON_DUPLICATE_KEY` at a key used twice in an object, keeping both rows.
