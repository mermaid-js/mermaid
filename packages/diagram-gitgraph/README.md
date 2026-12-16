# @mermaid-js/diagram-gitgraph

The git graph plugin for Mermaid v13: parser, model, layout and SVG renderer for `gitGraph` (`LR`, `TB` and `BT`), plus the language facet at `@mermaid-js/diagram-gitgraph/language`. Use `format: 'ascii'` for a branch-lane diagram.

`mermaid` already includes it. Install it yourself only when you use `@mermaid-js/mermaid-base` (or `mermaid/slim`). `@mermaid-js/diagram-gitgraph@v13-beta` is the version the newest `mermaid@v13-beta` depends on:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { gitGraph } from '@mermaid-js/diagram-gitgraph';

await mermaid.registerPlugins([gitGraph]);
```

Register diagrams on the same `mermaid` instance you render with (`@mermaid-js/mermaid-base` and `mermaid/slim` each have their own default instance).

> [!WARNING]
> APIs can change between builds. Pin an exact version.

## Text rendering

For text output with `mermaid-base` or `mermaid/slim`, register the diagram with its text renderer:

```js
import mermaid from '@mermaid-js/mermaid-base'; // or 'mermaid/slim'
import { gitGraph } from '@mermaid-js/diagram-gitgraph';
import { ascii } from '@mermaid-js/diagram-gitgraph/ascii';

await mermaid.registerPlugins([{ ...gitGraph, ascii }]);
```

Commit numbers follow creation order. The key gives IDs, tags and merge or cherry-pick parents. A crossing marked `╪` or `#` keeps independent paths separate. TB and BT number the lanes across the page.

Unicode

```text
          1   2   3

main      ●┐     ┌◎
           │     │
develop    │ ┌◆┐ │
           │ │ │ │
           ├─┘ │ │
           └───╪─┤
               └─┘

1  a
2  b
3  c [v1]  merge a + b
```

Ascii

```text
          1   2   3

main      o+     +M
           |     |
develop    | +*+ |
           | | | |
           +-+ | |
           +---#-+
               +-+

1  a
2  b
3  c [v1]  merge a + b
```
