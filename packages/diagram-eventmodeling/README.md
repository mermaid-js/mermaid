# @mermaid-js/diagram-eventmodeling

The event modeling plugin for Mermaid v13: parser, model, layout and SVG renderer for `eventmodeling`, plus the language facet at `@mermaid-js/diagram-eventmodeling/language`. Use `format: 'ascii'` to draw typed frames and follow their source relations on a cell grid.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-eventmodeling@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { eventmodeling } from '@mermaid-js/diagram-eventmodeling';

await mermaid.registerPlugins([eventmodeling]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { eventmodeling } from '@mermaid-js/diagram-eventmodeling';
import { ascii } from '@mermaid-js/diagram-eventmodeling/ascii';

await mermaid.registerPlugins([{ ...eventmodeling, ascii }]);
```

Frames appear in timeline order. The left rails start at a source frame and point into each destination. Dotted lines show inferred sources. A crossing marked `╪` or `#` keeps the two routes separate.

Unicode

```text
       ┌──────────────────┐
┌──────┤ 01 ui CartScreen │
│      │ UI/Automation    │
│      └──────────────────┘
│
│      ┌────────────────────┐
│ ┌────┤ 02 cmd AddItem     │
├┄╪┄┄┄►┤ Command/Read Model │
│ │    └────────────────────┘
│ │
│ │    ┌────────────────────┐
│ │ ┌──┤ 03 cmd RemoveItem  │
└┄╪┄╪┄►┤ Command/Read Model │
  │ │  └────────────────────┘
  │ │
  │ │  ┌────────────────────┐
  │ │  │ 04 evt ItemChanged │
  └─╪─►┤ Events             │
    └─►┤                    │
       └────────────────────┘
```

Ascii

```text
       +------------------+
+------+ 01 ui CartScreen |
|      | UI/Automation    |
|      +------------------+
|
|      +--------------------+
| +----+ 02 cmd AddItem     |
+.#...>+ Command/Read Model |
| |    +--------------------+
| |
| |    +--------------------+
| | +--+ 03 cmd RemoveItem  |
+.#.#.>+ Command/Read Model |
  | |  +--------------------+
  | |
  | |  +--------------------+
  | |  | 04 evt ItemChanged |
  +-#->+ Events             |
    +->+                    |
       +--------------------+
```
