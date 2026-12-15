# @mermaid-js/diagram-usecase

The usecase diagram plugin for Mermaid v13: lexer, parser, model, layout and SVG renderer for `usecase-beta`, plus the language facet at `@mermaid-js/diagram-usecase/language`. It lays out with the pipeline's engine (`layered` unless `layout` names `elk` or `compass`) and sketches with `@mermaid-js/plugin-hand-drawn` when that is registered. Text output (`format: 'ascii'`) is the lazily loaded `@mermaid-js/diagram-usecase/ascii` entry, which an SVG render never loads.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-usecase@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { usecase } from '@mermaid-js/diagram-usecase';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-usecase/ascii';

await mermaid.registerPlugins([{ ...usecase, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
