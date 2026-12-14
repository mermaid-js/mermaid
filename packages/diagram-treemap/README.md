# @mermaid-js/diagram-treemap

The treemap plugin for Mermaid v13: parser, model, layout and SVG renderer for `treemap` (and the older `treemap-beta`), plus the language facet at `@mermaid-js/diagram-treemap/language`. There is no text output (`format: 'ascii'`) for treemaps.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-treemap@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { treemap } from '@mermaid-js/diagram-treemap';

await mermaid.registerPlugins([treemap]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

The squarified tiling and the value formatting are ports of d3-hierarchy and d3-format (ISC); see `THIRD_PARTY_NOTICES`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.
