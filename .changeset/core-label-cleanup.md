---
'@mermaid-js/core': patch
'@mermaid-js/diagram-c4': patch
'@mermaid-js/diagram-cynefin': patch
'@mermaid-js/diagram-packet': patch
'@mermaid-js/diagram-radar': patch
'@mermaid-js/diagram-usecase': patch
'@mermaid-js/diagram-xychart': patch
---

refactor: labels are read only by the label handler (`labelSource`, `readLabel`). Removed from `@mermaid-js/core`: the `/text/v12-label` subpath, `markdownString`, and the `markdown` and `backslashBreak` options of `layoutLabel` (pass `markup`; a written `\n` is now a break only where the handler makes it one) and the deprecated `v12Markdown` option of `labelSource`. Nothing is drawn differently.
