# @mermaid-js/diagram-er

The entity relationship diagram plugin for Mermaid v13: parser, model, layout and SVG renderer, plus the language facet at `@mermaid-js/diagram-er/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-er@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { er } from '@mermaid-js/diagram-er';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-er/ascii';

await mermaid.registerPlugins([{ ...er, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
