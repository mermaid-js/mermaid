# @mermaid-js/diagram-state

The state diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for both `stateDiagram` and `stateDiagram-v2`, plus the language facet at `@mermaid-js/diagram-state/language`. There is no text output (`format: 'ascii'`) for state diagrams.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-state@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { state } from '@mermaid-js/diagram-state';

await mermaid.registerPlugins([state]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
