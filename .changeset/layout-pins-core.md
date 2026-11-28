---
'@mermaid-js/core': patch
'@mermaid-js/shared': patch
'mermaid': patch
---

feat: layout nodes can carry a pin (`LayoutNode.pin`, the pinned centre), filled through the new `@mermaid-js/shared/layout/pin` subpath. Layout loaders and layout manifests declare `supports: ['pin']`; a pinned diagram drawn by a layout without it warns `LAYOUT_PIN_IGNORED` once (D771).
