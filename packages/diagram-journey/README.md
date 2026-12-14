# @mermaid-js/diagram-journey

The user journey diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `journey`, plus the language facet at `@mermaid-js/diagram-journey/language`. There is no text output (`format: 'ascii'`) for user journeys.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-journey@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { journey } from '@mermaid-js/diagram-journey';

await mermaid.registerPlugins([journey]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
