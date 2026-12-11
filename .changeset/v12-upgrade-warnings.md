---
'@mermaid-js/core': patch
'mermaid': patch
---

feat: emit a once-per-render `HTML_NOT_RENDERED` diagnostic for HTML-only labels (and `<img>` when `imageLabels` is false) without an HTML labels extension, append `@mermaid-js/mermaid-max` and migration-guide guidance to `HTML_NOT_RENDERED`, `MATH_NOT_RENDERED` and `ICON_NOT_RENDERED` when the corresponding plugin is not registered, and surface these upgrade warnings to `console.warn` during `mermaid.run()`.
