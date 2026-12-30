---
'@mermaid-js/shared': patch
---

Allow parenthesized CSS color function values (such as `rgb(...)`, `rgba(...)`, `hsl(...)`, and `color-mix(...)`) in flowchart and agentflow `classDef`, `style`, and `linkStyle` statements. Note: `transform: rotate(...)` is parsed without a syntax error, though `transform` remains dropped during SVG rendering.
