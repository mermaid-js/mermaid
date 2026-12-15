# @mermaid-js/diagram-xychart

The XY chart plugin for Mermaid v13: parser, model, layout and SVG renderer for `xychart` (and `xychart-beta`), plus the language facet at `@mermaid-js/diagram-xychart/language`. There is no text output (`format: 'ascii'`) for XY charts.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-xychart@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { xychart } from '@mermaid-js/diagram-xychart';

await mermaid.registerPlugins([xychart]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

Its options are v12's `xyChart` config section, read from `initialize()`, front matter and `%%{init}`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.
