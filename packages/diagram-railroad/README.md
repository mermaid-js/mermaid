# @mermaid-js/diagram-railroad

The railroad diagram plugin for Mermaid v13: parsers for v12's four notations (`railroad-beta`, `railroad-ebnf-beta`, `railroad-abnf-beta`, `railroad-peg-beta`) onto one model, v12's railroad layout and an SVG renderer, plus the language facet at `@mermaid-js/diagram-railroad/language`. Text output (`format: 'ascii'`) comes from the lazily loaded `@mermaid-js/diagram-railroad/ascii` entry, which an SVG render never loads.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-railroad@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { railroad } from '@mermaid-js/diagram-railroad';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-railroad/ascii';

await mermaid.registerPlugins([{ ...railroad, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
