# @mermaid-js/diagram-quadrant

The quadrant chart plugin for Mermaid v13: parser, model, layout and SVG renderer for `quadrantChart`, plus the language facet at `@mermaid-js/diagram-quadrant/language`. There is no text output (`format: 'ascii'`) for quadrant charts.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-quadrant@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { quadrant } from '@mermaid-js/diagram-quadrant';

await mermaid.registerPlugins([quadrant]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
