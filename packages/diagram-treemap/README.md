# @mermaid-js/diagram-treemap

The treemap plugin for Mermaid v13: parser, model, layout and SVG renderer for `treemap` (and the older `treemap-beta`), plus the language facet at `@mermaid-js/diagram-treemap/language`. The `/ascii` entry renders the diagram in a terminal.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-treemap@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { treemap } from '@mermaid-js/diagram-treemap';

await mermaid.registerPlugins([treemap]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

The squarified tiling and the value formatting are ports of d3-hierarchy and d3-format (ISC); see `THIRD_PARTY_NOTICES`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

Rectangles keep the layout order and approximate each tile’s share of its parent. A numbered key gives the full path and formatted value when a label cannot fit. The treemap options control value visibility and formatting.

The [example diagram](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/treemap/baseline/config/value-formats.mmd) renders with Unicode drawing glyphs by default.

```text
Market share
┌─────────────────────────┐┌─────────────────────────┐
│Region A  50.0%          ││Region B  50.0%          │
│┌─────────────┐ ┌───────┐││┌───────────────────────┐│
││Alpha  31.2% │ │1      ││││Gamma  27.0%           ││
││             │ │       ││││                       ││
││             │ │       ││││                       ││
││             │ │       ││││                       ││
││             │ │       ││││                       ││
││             │ │       │││└───────────────────────┘│
││             │ │       │││┌───────────────────────┐│
││             │ │       ││││Delta  23.0%           ││
││             │ │       ││││                       ││
││             │ │       ││││                       ││
││             │ │       ││││                       ││
│└─────────────┘ └───────┘││└───────────────────────┘│
└─────────────────────────┘└─────────────────────────┘
1  Region A / Beta  18.8%
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
Market share
+-------------------------++-------------------------+
|Region A  50.0%          ||Region B  50.0%          |
|+-------------+ +-------+||+-----------------------+|
||Alpha  31.2% | |1      ||||Gamma  27.0%           ||
||             | |       ||||                       ||
||             | |       ||||                       ||
||             | |       ||||                       ||
||             | |       ||||                       ||
||             | |       |||+-----------------------+|
||             | |       |||+-----------------------+|
||             | |       ||||Delta  23.0%           ||
||             | |       ||||                       ||
||             | |       ||||                       ||
||             | |       ||||                       ||
|+-------------+ +-------+||+-----------------------+|
+-------------------------++-------------------------+
1  Region A / Beta  18.8%
```
