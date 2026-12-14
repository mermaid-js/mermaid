# @mermaid-js/diagram-ishikawa

The Ishikawa (fishbone) diagram plugin for Mermaid v13: parser, model, layout (v12's fishbone geometry) and SVG renderer for `ishikawa` and `ishikawa-beta`, text output (`format: 'ascii'`, an outline of the effect and its causes) from the lazily loaded `@mermaid-js/diagram-ishikawa/ascii`, plus the language facet at `@mermaid-js/diagram-ishikawa/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-ishikawa@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { ishikawa } from '@mermaid-js/diagram-ishikawa';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-ishikawa/ascii';

await mermaid.registerPlugins([{ ...ishikawa, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
