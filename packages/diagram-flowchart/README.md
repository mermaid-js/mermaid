# @mermaid-js/diagram-flowchart

The flowchart diagram plugin for Mermaid v13: parser, model, layout and SVG renderer, plus text output from `@mermaid-js/diagram-flowchart/ascii`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-flowchart@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { flowchart } from '@mermaid-js/diagram-flowchart';

await mermaid.registerPlugins([flowchart]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
