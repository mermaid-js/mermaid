---
'@mermaid-js/mermaid-base': patch
'mermaid': patch
'@mermaid-js/mermaid-max': patch
---

Unify all three distribution tiers (`@mermaid-js/mermaid-base`, `mermaid`, `@mermaid-js/mermaid-max`) and `mermaid/slim` onto one public API (default `mermaid` instance, named methods, and zero-arg `createMermaid()`), registering first-party diagrams on `mermaid-base` and `mermaid/slim` via `registerPlugins()` as eager objects or lazy `{ id, loader, ascii? }` entries (D925, #9179).
