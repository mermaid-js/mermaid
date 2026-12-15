# @mermaid-js/diagram-state

The state diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for both `stateDiagram` and `stateDiagram-v2`, plus the language facet at `@mermaid-js/diagram-state/language`. Its text entry draws composite states and concurrent regions with their transitions.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-state@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { state } from '@mermaid-js/diagram-state';
import { ascii } from '@mermaid-js/diagram-state/ascii';

await mermaid.registerPlugins([{ ...state, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text output

Request `format: 'ascii'` for either state source form. A solid frame encloses a composite, and dotted dividers separate concurrent regions. Each start and end symbol appears in its own region. Arrowheads show which frame or state a transition reaches. Embedded diagrams retain their own text inside their frame.

The three-region divider fixture renders as follows in the default Unicode charset.

```text
┌─────────────── s2 ───────────────┐
│           ┆           ┆          │
│           ┆           ┆          │
│           ┆           ┆          │
│  ┌────┐   ┆  ┌────┐   ┆  ┌────┐  │
│  │ s3 │   ┆  │ s4 │   ┆  │ 55 │  │
│  └────┘   ┆  └────┘   ┆  └────┘  │
│           ┆           ┆          │
│           ┆           ┆          │
└──────────────────────────────────┘
```

With `ascii: { charset: 'ascii' }` the same diagram uses printable ASCII connectors.

```text
+--------------- s2 ---------------+
|           :           :          |
|           :           :          |
|           :           :          |
|  +----+   :  +----+   :  +----+  |
|  | s3 |   :  | s4 |   :  | 55 |  |
|  +----+   :  +----+   :  +----+  |
|           :           :          |
|           :           :          |
+----------------------------------+
```
