---
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/language-service': patch
---

Flowcharts now animate step-by-step edges (`step` metadata, `flowchart.stepDuration`) in SVG, respect `prefers-reduced-motion`, and draw step number badges when `flowchart.stepNumbers` is enabled.
