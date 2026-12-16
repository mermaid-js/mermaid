# @mermaid-js/diagram-sankey

The sankey diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `sankey` (and `sankey-beta`), with d3-sankey 0.12.3's layout re-implemented (no dependency), a gradient per link by default, `nodeColors` and both label styles, plus the language facet at `@mermaid-js/diagram-sankey/language`. Text output loads on demand from `@mermaid-js/diagram-sankey/ascii`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-sankey@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { sankey } from '@mermaid-js/diagram-sankey';

await mermaid.registerPlugins([sankey]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

Pass `{ format: 'ascii' }` to render a network with one vertical rail per node. Each horizontal row starts at its source rail and ends with an arrow at its destination. Read the quantity printed on the row, including the configured prefix and suffix. A crossing (`╪` or `x`) lets the flow pass another rail. Node headings include totals when `sankey.showValues` is enabled. Narrow widths can move labels and quantities into a numbered key.

The [alignment fixture](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/sankey/nightly-check/justify-nodes.mmd) splits the 12 arriving at c between d and y. With the default Unicode charset it renders as follows.

```text
a 8   x 4   b 8   c 12  d 8   e 8 y 4
└─8───╪────►┤     │     │     │   │
      │     └─8──►┤     │     │   │
      │           ├─8──►┤     │   │
      │           │     └─8──►┘   │
      └─4────────►┤               │
                  └─4────────────►┘
```

With `ascii: { charset: 'ascii' }` the same network uses ASCII strokes.

```text
a 8   x 4   b 8   c 12  d 8   e 8 y 4
+-8---x---->+     |     |     |   |
      |     +-8-->+     |     |   |
      |           +-8-->+     |   |
      |           |     +-8-->+   |
      +-4-------->+               |
                  +-4------------>+
```

Pass `styled: true` to read the node rails, labels and link strokes as styled runs. Node fills color the heading background, while a literal link color sets the foreground of both its stroke and quantity. Node and link series use their respective zero-based model indices.
