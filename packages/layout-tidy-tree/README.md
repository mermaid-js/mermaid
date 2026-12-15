# @mermaid-js/layout-tidy-tree

Tidy Tree layout for Mermaid v13 (`layout: tidy-tree`), implemented in pure TypeScript with zero runtime dependencies using Atze van der Ploeg's (2014) linear-time non-layered tidy-tree algorithm.

```js
import mermaid from 'mermaid';
import tidyTreeLayouts from '@mermaid-js/layout-tidy-tree';

mermaid.registerLayoutLoaders(tidyTreeLayouts);
```

Installing the package does not enable it: register it as above. In Node (SSR), `await autoload(mermaid)` from `@mermaid-js/plugin-autoload` also registers it when your `package.json` lists it (its `mermaid` manifest).

Then a diagram that names `tidy-tree` is laid out by this engine:

```
---
config:
  layout: tidy-tree
---
flowchart TB
  A --> B
  A --> C
```

- **Name:** `tidy-tree`. Set it with `layout: tidy-tree` (top level or in a diagram's config section).
- **No default changes.** Registering the package lays out only the diagrams that name `tidy-tree`; every other diagram keeps its default layout engine.
- **Config:** the `tidyTree` section (`orientation`). The key is known only while the package is registered; see the config reference.
- **Synchronous & zero dependencies.** The engine runs in-process in pure TypeScript with no DOM and no runtime dependencies. `render()` loads the engine the first time a diagram names `tidy-tree`; `renderSync()` works after `preload({ types: ['flowchart'], layouts: ['tidy-tree'] })` or `prepare()`.
- **Text output** (`format: 'ascii'`) always uses the built-in `layered` engine, with one `ASCII_DROPPED` warning for the layout, without loading this engine.

Licence: MIT. See `THIRD_PARTY_NOTICES` for algorithm attribution.
