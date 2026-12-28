---
'@mermaid-js/shared': patch
'@mermaid-js/diagram-usecase': patch
---

Apply `font-style: oblique` from `classDef` and `style` to HTML labels, use-case labels and text output, like `italic` does.

In core SVG output this also writes `font-style: italic` on the label `tspan`, overriding the parent `oblique`, so oblique degrades to italic there.
