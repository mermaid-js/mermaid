---
'@mermaid-js/core': patch
---

fix: nested `contrast()` theme rules now compose their inner luminance choice live under `cssVariables`, so overriding `--mermaid-background` or `--mermaid-edgeLabelBackground` on a dark theme picks black or white ink instead of freezing the build-time fallback (#1360).
