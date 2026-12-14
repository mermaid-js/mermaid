# @mermaid-js/diagram-c4

The C4 diagram plugin for Mermaid v13: lexer, parser, model, the grid layout with its relation router and the SVG renderer for `C4Context`, `C4Container`, `C4Component`, `C4Dynamic` and `C4Deployment`, plus the language facet at `@mermaid-js/diagram-c4/language`. Text output (`format: 'ascii'`) is the lazily loaded `@mermaid-js/diagram-c4/ascii` entry.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-c4@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { c4 } from '@mermaid-js/diagram-c4';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-c4/ascii';

await mermaid.registerPlugins([{ ...c4, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
