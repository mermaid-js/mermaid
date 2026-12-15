# @mermaid-js/layout-elk

ELK layouts for Mermaid v13, on [elkjs](https://github.com/kieler/elkjs) 0.12.0. The package keeps its v12 name and registration snippet:

```js
import mermaid from 'mermaid';
import elkLayouts from '@mermaid-js/layout-elk';

mermaid.registerLayoutLoaders(elkLayouts);
```

Installing the package does not enable it: register it as above. In Node (SSR), `await autoload(mermaid)` from `@mermaid-js/plugin-autoload` also registers it when your `package.json` lists it (its `mermaid` manifest), `lineHops` included.

Then a diagram that names an ELK layout is laid out by ELK:

```
---
config:
  layout: elk
---
flowchart LR
  A --> B
```

- **Names:** `elk` and `elk.layered` (ELK's layered algorithm), `elk.stress`, `elk.force`, `elk.mrtree`, `elk.sporeOverlap`, `elk.box`, `elk.rectpacking` and `elk.radial`. Set one with `layout:` (top level or a diagram's section) or use the `flowchart-elk` header. Flowchart, class, state and ER diagrams take them.
- **No default changes.** Registering the package lays out only the diagrams that name ELK; every other diagram stays on the built-in `layered` engine.
- **Config:** the v12 `elk` section (`mergeEdges`, `preset`, `nodePlacementStrategy`, `cycleBreakingStrategy`, `considerModelOrder`, `lineHops`, `straightenEdges`, `keepEntryNodeOnTop`, `orientFeedbackEdges`, …), with v12 develop's defaults. The keys are known only while the package is registered; the full list is in the config reference.
- **Synchronous.** The engine runs in-process, with no worker and no timer. `render()` loads elkjs the first time a diagram names an ELK layout; `renderSync` works once `prepare()` has loaded it. Web Worker hosts are not supported, as in v12.
- **Text output** (`format: 'ascii'`) always uses the built-in `layered` engine, with one `ASCII_DROPPED` warning for the layout.

Warnings:

| Code | When |
| --- | --- |
| `ELK_NOT_INSTALLED` | A diagram names an ELK layout and this package is not registered. Comes from `mermaid`; the diagram is drawn with `layered`. |
| `ELK_ALGORITHM_IGNORED` | A subgraph sets `@{ algorithm: … }`. Parsed, not applied yet: the subgraph is laid out with the diagram's algorithm. |
| `ELK_RADIAL_NOT_A_TREE` | `elk.radial` on a graph that is not one tree (a cycle, a node with two parents, more than one tree, or a subgraph). Drawn with `layered`. |

What differs from v12 is listed in MIGRATION.md under "ELK". Parity is with v12's ELK options, not its pixels.

Licence: MIT. elkjs is `EPL-2.0 OR GPL-3.0-or-later`; see `THIRD_PARTY_NOTICES`.

Install `@mermaid-js/layout-elk@v13-beta` together with the newest `mermaid@v13-beta`.

> [!WARNING]
> APIs can change between builds. Pin an exact version.
