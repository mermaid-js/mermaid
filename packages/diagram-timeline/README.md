# @mermaid-js/diagram-timeline

The timeline plugin for Mermaid v13: parser, model, layout, SVG and text renderers for `timeline` (`LR` and `TD`), plus the language facet at `@mermaid-js/diagram-timeline/language`.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-timeline@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { timeline } from '@mermaid-js/diagram-timeline';

await mermaid.registerPlugins([timeline]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { timeline } from '@mermaid-js/diagram-timeline';
import { ascii } from '@mermaid-js/diagram-timeline/ascii';

await mermaid.registerPlugins([{ ...timeline, ascii }]);
```

Periods progress across columns in LR timelines and down rows in TD timelines. Branches place each event next to its period. [Example source](https://github.com/mermaid-js/mermaid/blob/develop/e2e/diagrams/timeline/baseline/sections/leading-periods.mmd).

With `ascii.charset` set to `unicode`

```text
1990
└─ before any section

Early
2000
└─ first

Later
2010
└─ second

Early
2020
└─ third
```

With `ascii.charset` set to `ascii`

```text
1990
+- before any section

Early
2000
+- first

Later
2010
+- second

Early
2020
+- third
```
