# @mermaid-js/diagram-block

The block diagram plugin for Mermaid v13: lexer, parser, model, the column-grid layout and the SVG renderer for `block` (and `block-beta`), with block arrows, composites, spaces, spans, straight clipped edges and the composite palette, plus the language facet at `@mermaid-js/diagram-block/language` and text output (`format: 'ascii'`) from `@mermaid-js/diagram-block/ascii`, which loads only for a text render.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-block@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { block } from '@mermaid-js/diagram-block';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-block/ascii';

await mermaid.registerPlugins([{ ...block, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
