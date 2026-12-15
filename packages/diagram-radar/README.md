# @mermaid-js/diagram-radar

The radar chart plugin for Mermaid v13: parser, model, layout, SVG and text renderers for `radar-beta`, plus the language facet at `@mermaid-js/diagram-radar/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-radar@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { radar } from '@mermaid-js/diagram-radar';
import { ascii } from '@mermaid-js/diagram-radar/ascii';

await mermaid.registerPlugins([{ ...radar, ascii }]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

The columns follow the curves in declaration order. Each axis row shows its exact value for each curve and a bar on the resolved radar scale. A dot marks a positive fraction smaller than one cell.

The [example diagram](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/radar/pr-check/should-render-a-radar-diagram-with-multiple-curves.mmd) renders with Unicode drawing glyphs by default.

```text
Best Radar Ever
Axis  c1            c2
A     1 ███         2 ███████
B     2 ███████     3 ██████████
C     3 ██████████  1 ███
```

With `ascii: { charset: 'ascii' }` the drawing uses ASCII marks.

```text
Best Radar Ever
Axis  c1            c2
A     1 ###         2 #######
B     2 #######     3 ##########
C     3 ##########  1 ###
```
