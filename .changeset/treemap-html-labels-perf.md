---
'@mermaid-js/core': patch
'@mermaid-js/plugin-html-labels': patch
'@mermaid-js/diagram-treemap': patch
---

perf: speed up treemap rendering with `@mermaid-js/plugin-html-labels` by adding `InlineBox.monotone` for binary-search font fitting, caching sanitized fragments and reusing a single off-screen measurement host per render, and clamping overflowing HTML placeholder boxes so truncated section headers and complex leaves never overflow their tiles (#8990).
