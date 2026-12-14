# @mermaid-js/diagram-timeline

The timeline plugin for Mermaid v13: parser, model, layout and SVG renderer for `timeline` (`LR` and `TD`), plus the language facet at `@mermaid-js/diagram-timeline/language`. There is no text output (`format: 'ascii'`) for timelines.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-timeline@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { timeline } from '@mermaid-js/diagram-timeline';

await mermaid.registerPlugins([timeline]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
