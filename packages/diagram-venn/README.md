# @mermaid-js/diagram-venn

The Venn diagram plugin for Mermaid v13: parser, model, layout (a port of venn.js 2.0.0's area-proportional solver) and SVG renderer for `venn-beta`, plus the language facet at `@mermaid-js/diagram-venn/language`. There is no text output (`format: 'ascii'`) for Venn diagrams.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-venn@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { venn } from '@mermaid-js/diagram-venn';

await mermaid.registerPlugins([venn]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

The solver's files carry the notices of venn.js (MIT) and fmin (BSD-3-Clause); see `THIRD_PARTY_NOTICES`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.
