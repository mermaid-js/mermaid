---
'@mermaid-js/core': patch
'@mermaid-js/diagram-architecture': patch
'@mermaid-js/shared': patch
'mermaid': patch
---

fix: a layout's `supports` is read as an offer, so a layout package that lists a value this Mermaid does not know still loads. An architecture diagram that names a layout whose plugin is not registered no longer warns `ARCHITECTURE_PLACEMENT_IGNORED`, and a registered layout plugin has its lines drawn from the sides they name, as `layered` has (`RenderContext.layoutFound`, D792).
