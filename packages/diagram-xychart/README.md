# @mermaid-js/diagram-xychart

The XY chart plugin for Mermaid v13: parser, model, layout and SVG renderer for `xychart` (and `xychart-beta`), plus the language facet at `@mermaid-js/diagram-xychart/language`. The `/ascii` entry renders the diagram in a terminal.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-xychart@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { xychart } from '@mermaid-js/diagram-xychart';

await mermaid.registerPlugins([xychart]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

Its options are v12's `xyChart` config section, read from `initialize()`, front matter and `%%{init}`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

Each series has its own mark. A crossing or coincident mark has a key giving the plot column and row (both start at one), series names and data coordinates. Tick labels that share cells appear below the plot. A category without a value has no mark.

The [example diagram](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/xychart/nightly-check/correct-distances-between-data-points.mmd) renders with Unicode drawing glyphs by default.

```text
1   │█         ●          █         ●
0.9 │█        · ·         █        ·
0.8 │█       ·   ·        █       ·
0.7 │█      ·     ·       █      ·
0.6 │█     ·       ·      █     ·
0.5 │█    ·         ··    █    ·
0.4 │█   ·            ·   █   ·
0.3 │█  ·              ·  █  ·
0.2 │█ ·                · █ ·
0.1 │█·                  ·█·
0   │×         █          ×         █
    └────────────────────────────────
     0  0.2   0.6    1  1.2   1.6   2

● line 1
█ bar 1
column 7  0.4
column 13  0.8
column 23  1.4
column 29  1.8
× [1,11]  line 1 (0, 0) / bar 1 (0, 1)
× [22,11]  line 1 (1.3333333333333333, 0) / bar 1 (1.3333333333333333, 1)
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
1   |#         o          #         o
0.9 |#        . .         #        .
0.8 |#       .   .        #       .
0.7 |#      .     .       #      .
0.6 |#     .       .      #     .
0.5 |#    .         ..    #    .
0.4 |#   .            .   #   .
0.3 |#  .              .  #  .
0.2 |# .                . # .
0.1 |#.                  .#.
0   |X         #          X         #
    +--------------------------------
     0  0.2   0.6    1  1.2   1.6   2

o line 1
# bar 1
column 7  0.4
column 13  0.8
column 23  1.4
column 29  1.8
X [1,11]  line 1 (0, 0) / bar 1 (0, 1)
X [22,11]  line 1 (1.3333333333333333, 0) / bar 1 (1.3333333333333333, 1)
```
