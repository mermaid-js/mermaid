# @mermaid-js/diagram-wardley

The Wardley map plugin for Mermaid v13: parser, model, layout and SVG renderer for `wardley-beta`, plus the language facet at `@mermaid-js/diagram-wardley/language`. The `/ascii` entry renders the diagram in a terminal.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-wardley@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { wardley } from '@mermaid-js/diagram-wardley';

await mermaid.registerPlugins([wardley]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

Its options are v12's `wardley-beta` config section, read from `initialize()`, front matter and `%%{init}`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

Each number marks a position on the visibility and evolution axes. The key gives the exact coordinates and names of occupants, including components that share a cell. A crossing is marked with `╪` (or `x` in ASCII). The two paths continue independently. Link rows use the source syntax for direction, and pipeline rows name each member.

The [example diagram](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/wardley/pr-check/3-should-render-pipelines.mmd) renders with Unicode drawing glyphs by default.

```text
Kettle Evolution Pipeline
Visibility
│
│                         3─┐
│                           │
│                           │
│                           ▼
│                 4────►1◄──5───────6
│                                   │
│                                   │
│                                   │
│                                   │
│                                   ▼
│                                   2
│
└──────────────────────────────────────────────────►
Evolution
0%-25%  Genesis
25%-50%  Custom Built
50%-75%  Product
75%-100%  Commodity
1  [57, 45]  Kettle  (component)
2  [10, 70]  Power  (component)
3  [95, 50]  User  (component)
4  [57, 35]  Campfire Kettle  (pipeline-component)
5  [57, 53]  Electric Kettle  (pipeline-component)
6  [57, 72]  Smart Kettle  (pipeline-component)
1 -> 2
3 -> 5
4 -> 1
5 -> 1
6 -> 1
Pipeline 1  4 Campfire Kettle, 5 Electric Kettle, 6 Smart Kettle
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
Kettle Evolution Pipeline
Visibility
|
|                         3-+
|                           |
|                           |
|                           v
|                 4---->1<--5-------6
|                                   |
|                                   |
|                                   |
|                                   |
|                                   v
|                                   2
|
+-------------------------------------------------->
Evolution
0%-25%  Genesis
25%-50%  Custom Built
50%-75%  Product
75%-100%  Commodity
1  [57, 45]  Kettle  (component)
2  [10, 70]  Power  (component)
3  [95, 50]  User  (component)
4  [57, 35]  Campfire Kettle  (pipeline-component)
5  [57, 53]  Electric Kettle  (pipeline-component)
6  [57, 72]  Smart Kettle  (pipeline-component)
1 -> 2
3 -> 5
4 -> 1
5 -> 1
6 -> 1
Pipeline 1  4 Campfire Kettle, 5 Electric Kettle, 6 Smart Kettle
```
