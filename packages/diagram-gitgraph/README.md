# @mermaid-js/diagram-gitgraph

The git graph plugin for Mermaid v13: parser, model, layout and SVG renderer for `gitGraph` (`LR`, `TB` and `BT`), plus the language facet at `@mermaid-js/diagram-gitgraph/language`. There is no text output (`format: 'ascii'`) for git graphs.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-gitgraph@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base';
import { gitGraph } from '@mermaid-js/diagram-gitgraph';

await mermaid.registerPlugins([gitGraph]);
```

> [!WARNING]
> APIs can change between builds. Pin an exact version.
