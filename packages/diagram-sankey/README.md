# @mermaid-js/diagram-sankey

The sankey diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `sankey` (and `sankey-beta`), with d3-sankey 0.12.3's layout re-implemented (no dependency), a gradient per link by default, `nodeColors` and both label styles, plus the language facet at `@mermaid-js/diagram-sankey/language`. SVG only: `format: 'ascii'` throws `UnsupportedFormatError`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-sankey@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { sankey } from '@mermaid-js/diagram-sankey';

await mermaid.registerPlugins([sankey]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
