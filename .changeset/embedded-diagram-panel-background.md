---
'@mermaid-js/core': patch
'@mermaid-js/diagram-flowchart': patch
'@mermaid-js/diagram-state': patch
---

fix: embedded diagram blocks now draw the host node's filled, rounded frame and title band around an opaque inset canvas panel filled with `embedBkg` (defaulting to `background`) instead of a transparent background (D903).
