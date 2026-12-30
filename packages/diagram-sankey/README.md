# @mermaid-js/diagram-sankey

The sankey diagram plugin for Mermaid v13: parser, model, layout and SVG renderer for `sankey` (and `sankey-beta`), with d3-sankey 0.12.3's layout re-implemented (no dependency), a gradient per link by default, `nodeColors` and both label styles, plus the language facet at `@mermaid-js/diagram-sankey/language`. Text output loads on demand from `@mermaid-js/diagram-sankey/ascii`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`):

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { sankey } from '@mermaid-js/diagram-sankey';

await mermaid.registerPlugins([sankey]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).



## Fixed flow scale

By default, each sankey diagram scales its flows to fit the available layout height.
Set `sankey.flowScale` to a finite positive number to specify a fixed number of layout
units per unit of flow. This allows quantitative comparisons across diagrams, including
different datasets or successive stages of a process.

For example, these two diagrams use the same fixed flow scale:

```mermaid
---
config:
  sankey:
    width: 400
    height: 200
    flowScale: 1
    useMaxWidth: false
---
sankey
Input,Output,20
```

```mermaid
---
config:
  sankey:
    width: 400
    height: 200
    flowScale: 1
    useMaxWidth: false
---
sankey
Input,Output,80
```

The link width and node heights in the second diagram are four times those in the
first, at the same display scale.

The configured height must accommodate the scaled nodes and their padding.
If the layout cannot fit or a positive flow width cannot be represented, rendering
throws an error instead of reducing the scale.
Invalid scale values warn and fall back to automatic scaling.

In fixed-scale mode, zero-valued links have zero width, and positive links are not
subject to the default minimum stroke width. SVG geometry in fixed-scale mode is
serialized with at most ten decimal places; a positive width or height that would
round to zero at that precision reports an error instead of drawing as zero.
Text output shows the source quantities and is not subject to the graphical
fixed-scale capacity check.

Use `useMaxWidth: false` and consistent SVG display scaling when comparing diagrams.
The surrounding document may still resize the SVG.

Omit `flowScale` to retain the default automatic scaling.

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
