# @mermaid-js/diagram-requirement

The requirement diagram plugin for Mermaid v13: lexer, parser, model, layout and SVG renderer for `requirementDiagram` (and v12's bare `requirement`), with v12's boxes, relations and markers, its own theme table (`requirementBackground`, `requirementBorderColor`, `relationColor`, …), the language facet at `@mermaid-js/diagram-requirement/language`, and text output (`format: 'ascii'`) from the lazily loaded `@mermaid-js/diagram-requirement/ascii` entry.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-requirement@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { requirement } from '@mermaid-js/diagram-requirement';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-requirement/ascii';

await mermaid.registerPlugins([{ ...requirement, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
