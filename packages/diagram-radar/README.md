# @mermaid-js/diagram-radar

The radar chart plugin for Mermaid v13: parser, model, layout and SVG renderer for `radar-beta`, plus the language facet at `@mermaid-js/diagram-radar/language`. There is no text output (`format: 'ascii'`) for radar charts.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-radar@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { radar } from '@mermaid-js/diagram-radar';

await mermaid.registerPlugins([radar]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
