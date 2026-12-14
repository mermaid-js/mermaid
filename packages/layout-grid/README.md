# @mermaid-js/layout-grid

Grid layout for Mermaid v13 (`layout: grid`): deterministic row and column placement with orthogonal edge routing, implemented in pure TypeScript with zero runtime dependencies.

```js
import mermaid from 'mermaid';
import gridLayouts from '@mermaid-js/layout-grid';

mermaid.registerLayoutLoaders(gridLayouts);
```

Installing the package does not enable it: register it as above (or use `@mermaid-js/mermaid-max`, which registers it automatically). In Node (SSR), `await autoload(mermaid)` from `@mermaid-js/plugin-autoload` also registers it when your `package.json` lists it (its `mermaid` manifest).

Then any graph diagram that names `grid` is laid out by this engine:

```
---
config:
  layout: grid
---
flowchart TB
  A@{ row: 1, column: 1 } --> B@{ row: 1, column: 2 }
  B --> C@{ row: 2, column: 2 }
```

- **Name:** `grid`. Set it with `layout: grid` (top level or in a diagram's config section).
- **No default changes.** Registering the package lays out only the diagrams that name `grid`; every other diagram keeps its default layout engine.
- **Config:** the `grid` section (`placements`, `columns`, `rowGap`, `columnGap`, `cellGap`, `containerPadding`, `titleGap`, `horizontalAlign`, `verticalAlign`, `curve`, `edgeCornerRadius`, `lineHops`). The key is known only while the package is registered; see the config reference.
- **Synchronous & zero dependencies.** The engine runs in-process in pure TypeScript with no DOM and no runtime dependencies. `render()` loads the engine the first time a diagram names `grid`; `renderSync()` works after `preload({ types: ['flowchart'], layouts: ['grid'] })` or `prepare()`.
- **Text output** (`format: 'ascii'`) always uses the built-in `layered` engine, with one `ASCII_DROPPED` warning for the layout, without loading this engine.

Licence: MIT.
