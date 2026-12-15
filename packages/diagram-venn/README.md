# @mermaid-js/diagram-venn

The Venn diagram plugin for Mermaid v13: parser, model, layout (a port of venn.js 2.0.0's area-proportional solver) and SVG renderer for `venn-beta`, plus the language facet at `@mermaid-js/diagram-venn/language`. The `/ascii` entry renders the diagram in a terminal.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-venn@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { venn } from '@mermaid-js/diagram-venn';

await mermaid.registerPlugins([venn]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

The solver's files carry the notices of venn.js (MIT) and fmin (BSD-3-Clause); see `THIRD_PARTY_NOTICES`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

Each mark identifies one set in the region on that row. The Size column identifies default quantities. Text addressed to a region appears alongside its members.

The [example diagram](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/venn/pr-check/16-should-render-a-venn-diagram-with-a-3-set-union-without-explicit-pairwise-subsets.mmd) renders with Unicode drawing glyphs by default.

```text
Innovation
Region      Desirable  Feasible  Viable  Size
Desirable   ●                            10 (default)
Feasible               ●                 10 (default)
Viable                           ●       10 (default)
Innovation  ●          ●         ●       1.1111111111111112 (default)
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
Innovation
Region      Desirable  Feasible  Viable  Size
Desirable   x                            10 (default)
Feasible               x                 10 (default)
Viable                           x       10 (default)
Innovation  x          x         x       1.1111111111111112 (default)
```
