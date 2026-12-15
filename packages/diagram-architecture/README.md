# @mermaid-js/diagram-architecture

The architecture diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `architecture-beta`. Services, junctions and groups are placed on a grid from the sides each edge names by core's `compass` engine (no cytoscape, the same layout on every render), and v12's built-in icons (`database`, `server`, `disk`, `internet`, `cloud`, `unknown`, `blank`) are drawn by the package itself. Icons from other packs come through `@mermaid-js/plugin-icons`. Text output draws service ports, group borders, and junctions with a numbered key for each connection. The language facet (completion, hover, rename and the rest, for `@mermaid-js/language-service`) is at `@mermaid-js/diagram-architecture/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-architecture@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { architecture } from '@mermaid-js/diagram-architecture';

import { ascii } from '@mermaid-js/diagram-architecture/ascii';

await mermaid.registerPlugins([{ ...architecture, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text output

With `format: 'ascii'`, services and nested groups have frames. A junction has a dot and a key giving its ID and zero-based column and row. Each edge has a key naming the side of each endpoint, both arrowheads and its label. An endpoint prefixed with `group` meets the group's frame. Service titles and text icons stay with the service. Pictorial icons produce an `ASCII_DROPPED` warning.

In the group-edge fixture, routes 1 and 2 meet at junction `j1`. Route 3 connects the two frames. The default Unicode charset draws it as follows.

```text
┌─────────────┐                       ┌─────────────┐
│a            │                       │b            │
│Region A     │                       │Region B     │
│             │                       │             │
│    ┌──┐     │                       │    ┌──┐     │
│    │s1│     │                       │    │s4│     │
│    │S1├─────┼──1────────●────────2──┼────┤S4│     │
│    └──┘     ├───────────3───────────┤    └──┘     │
│             │                       │             │
└─────────────┘                       └─────────────┘

[1] j1.L -- s1.R
[2] j1.R -- s4.L
[3] group a.R -- group b.L
● j1 (26,6)
```

With `ascii: { charset: 'ascii' }` the same diagram uses printable ASCII connectors.

```text
+-------------+                       +-------------+
|a            |                       |b            |
|Region A     |                       |Region B     |
|             |                       |             |
|    +--+     |                       |    +--+     |
|    |s1|     |                       |    |s4|     |
|    |S1+-----+--1--------*--------2--+----+S4|     |
|    +--+     +-----------3-----------+    +--+     |
|             |                       |             |
+-------------+                       +-------------+

[1] j1.L -- s1.R
[2] j1.R -- s4.L
[3] group a.R -- group b.L
* j1 (26,6)
```
