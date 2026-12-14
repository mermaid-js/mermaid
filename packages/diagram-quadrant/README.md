# @mermaid-js/diagram-quadrant

The quadrant chart plugin for Mermaid v13: parser, model, layout, SVG and text renderers for `quadrantChart`, plus the language facet at `@mermaid-js/diagram-quadrant/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-quadrant@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { quadrant } from '@mermaid-js/diagram-quadrant';

await mermaid.registerPlugins([quadrant]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

undefined [Example source](../../e2e/diagrams/quadrant-chart/baseline/points/edges.mmd).

With `ascii.charset` set to `unicode`

```text
Top
┌──────────────┬──────────────┐
│Q2            │Q1            │
│              │             4│
│              │              │
│              │              │
│              │              │
├1─────────────┼─────────────2┤
│Q3            │Q4            │
│              │              │
│              │              │
│              │              │
│3             │              │
└──────────────┴──────────────┘
Bottom
Left                      Right

1  A long label on the left edge (0, 0.5)
2  Right edge with a long label (1, 0.5)
3  Bottom corner (0, 0)
4  Top corner (1, 1)
```

With `ascii.charset` set to `ascii`

```text
Top
+--------------+--------------+
|Q2            |Q1            |
|              |             4|
|              |              |
|              |              |
|              |              |
+1-------------+-------------2+
|Q3            |Q4            |
|              |              |
|              |              |
|              |              |
|3             |              |
+--------------+--------------+
Bottom
Left                      Right

1  A long label on the left edge (0, 0.5)
2  Right edge with a long label (1, 0.5)
3  Bottom corner (0, 0)
4  Top corner (1, 1)
```


## Text output

Numbers identify occupied cells in model order. The key lists every point at a location, including points that coincide after rounding to the grid. Points on an axis edge remain inside the outer frame.

The [example diagram](../../e2e/diagrams/quadrant-chart/baseline/points/edges.mmd) renders with Unicode drawing glyphs by default.

```text
Top
┌──────────────┬──────────────┐
│Q2            │Q1            │
│              │             4│
│              │              │
│              │              │
│              │              │
├1─────────────┼─────────────2┤
│Q3            │Q4            │
│              │              │
│              │              │
│              │              │
│3             │              │
└──────────────┴──────────────┘
Bottom
Left                      Right

1  A long label on the left edge (0, 0.5)
2  Right edge with a long label (1, 0.5)
3  Bottom corner (0, 0)
4  Top corner (1, 1)
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
Top
+--------------+--------------+
|Q2            |Q1            |
|              |             4|
|              |              |
|              |              |
|              |              |
+1-------------+-------------2+
|Q3            |Q4            |
|              |              |
|              |              |
|              |              |
|3             |              |
+--------------+--------------+
Bottom
Left                      Right

1  A long label on the left edge (0, 0.5)
2  Right edge with a long label (1, 0.5)
3  Bottom corner (0, 0)
4  Top corner (1, 1)
```
