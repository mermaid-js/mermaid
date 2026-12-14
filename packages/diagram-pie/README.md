# @mermaid-js/diagram-pie

The pie chart plugin for Mermaid v13: parser, model, layout and SVG renderer for `pie`, plus the language facet at `@mermaid-js/diagram-pie/language`. There is no text output (`format: 'ascii'`) for pie charts.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-pie@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { pie } from '@mermaid-js/diagram-pie';

await mermaid.registerPlugins([pie]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
