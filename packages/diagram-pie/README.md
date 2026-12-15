# @mermaid-js/diagram-pie

The pie chart plugin for Mermaid v13: parser, model, layout and SVG renderer for `pie`, plus the language facet at `@mermaid-js/diagram-pie/language`. The `/ascii` entry draws the slices as bars on a common scale.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-pie@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { pie } from '@mermaid-js/diagram-pie';

await mermaid.registerPlugins([pie]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.


## Text output

Pass `{ format: 'ascii' }` to see each slice's share of the total. The dot marks a positive amount smaller than one cell. A zero slice has an empty bar. The `showData` keyword includes the raw values in brackets.

The [tiny slices fixture](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/pie/baseline/data/show-data-and-tiny-slices.mmd) renders with Unicode bars by default.

```text
Tiny and zero slices
Large [500]   ████████████████      80%
Tiny [2]      .                     0%
Zero [0]                            0%
Medium [120]  ████                  19%
```

With `ascii: { charset: 'ascii' }`, bars use number signs.

```text
Tiny and zero slices
Large [500]   ################      80%
Tiny [2]      .                     0%
Zero [0]                            0%
Medium [120]  ####                  19%
```
