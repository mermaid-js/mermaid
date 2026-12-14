# @mermaid-js/diagram-mindmap

The mindmap plugin for Mermaid v13: parser, model, layout and SVG renderer for `mindmap`, plus the language facet at `@mermaid-js/diagram-mindmap/language`. Mindmaps are laid out with core's two-sided `tree` engine (`@mermaid-js/core/layout/tree`) unless config names another engine. There is no text output (`format: 'ascii'`) for mindmaps.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-mindmap@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { mindmap } from '@mermaid-js/diagram-mindmap';

await mermaid.registerPlugins([mindmap]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
