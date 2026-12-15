# @mermaid-js/diagram-json

The JSON diagram plugin for Mermaid v13: lexer, parser, model, layout, SVG renderer and text output for `json` (and `json-beta`, which means the same), plus the language facet at `@mermaid-js/diagram-json/language`. It draws a strict RFC 8259 JSON document as boxes of rows: a nested object is a box of its own, joined to its row in the parent by an edge. The boxes are laid out with the pipeline's engine (`layered` unless `layout` names another). Text output (`format: 'ascii'`) is the separate entry `@mermaid-js/diagram-json/ascii`: frames with aligned rows, and in LR and RL edges that leave from their rows.

```
json
{
  "name": "Apple",
  "calories": 52,
  "ripe": true
}
```

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-json@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { json } from '@mermaid-js/diagram-json';
// Optional: include for text output (`format: 'ascii'`):
import { ascii } from '@mermaid-js/diagram-json/ascii';

await mermaid.registerPlugins([{ ...json, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.
