---
description: 'How to write a layout engine for Mermaid: what an engine receives and returns, what it must guarantee, how it is selected, and how to test it.'
---

# Layout maker's guide

A layout engine decides where the nodes and groups of a diagram sit and which points each edge passes through. This guide describes the data an engine receives, the data it returns, what it must guarantee, and how to add an engine to this repository as a `packages/layout-<name>` package.

An engine is one synchronous function. It receives a graph in which every box is already measured, and it returns numbers: a centre for every node and group, and a list of points for every edge. It never measures text, never touches the DOM and never writes SVG. Because of that an engine can be tested in Node without a browser.

```ts
type LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel;
```

All the types in this guide are defined in [`packages/core/src/layout/types.ts`](../../core/src/layout/types.ts) and exported from `@mermaid-js/core/layout`.

For where layout sits among the other stages, read [architecture.md](./architecture.md). For the other kinds of plugin and for how registration works in general, read the [plugin maker's guide](./plugin-makers-guide.md).

## Where layout sits in a render

```mermaid
flowchart LR
  text["Diagram text"] --> parse["Parse"]
  parse --> measure["Diagram measures labels and builds a LayoutGraph"]
  measure --> engine["Layout engine"]
  engine --> model["LayoutModel"]
  model --> hooks["postLayout hooks"]
  hooks --> render["Diagram draws shapes and edges"]
  render --> svg["SVG string"]
```

The diagram package owns the two steps around the engine. Before layout it turns its parsed model into a `LayoutGraph` and measures every label. After layout it reads the `LayoutModel` and draws. The engine only sees the graph, so one engine works for every diagram type that produces a graph.

Diagram types that produce a graph are the ones whose plugin declares `layoutKind: 'graph'`: flowchart, class, state, ER, requirement, architecture, mindmap, usecase, agentflow and JSON. Types such as sequence, gantt or pie compute their own geometry and never call an engine.

## What an engine receives

### `LayoutGraph`

| Field | Type | Meaning |
| --- | --- | --- |
| `direction` | `'TB' \| 'BT' \| 'LR' \| 'RL'` | The flow direction the author asked for |
| `nodes` | `LayoutNode[]` | Every box to place |
| `edges` | `LayoutEdge[]` | Every connection to route |
| `groups` | `LayoutGroup[]` | Every container, such as a flowchart subgraph. Groups nest through `parent` |
| `spacing` | `{ node, rank, edge }` | The distance to keep between nodes in one rank, between ranks, and between edges that run side by side |
| `diagramPadding` | `number`, optional | The margin around the whole drawing. Treat a missing value as 0 |
| `routing` | `'curved' \| 'stepped' \| 'straight'`, optional | How the diagram will draw edges through your points. Treat a missing value as `'curved'` |
| `headRoom` | `number`, optional | The room an arrowhead takes at the end of an edge |
| `availableWidth` | `number`, optional | A width the drawing should fit into. Mermaid sets it when the caller gave the render a width. An engine may lay out tighter to honour it |
| `turnedSpacing` | `{ node, rank, edge }`, optional | Spacing to use if the engine turns a horizontal drawing to vertical to fit `availableWidth` |
| `metrics` | `LayoutMetrics`, optional | Length constants of the built-in engine in the units of this render |
| `grid` | `number`, optional | Set only for text output, which always uses the built-in engine. An engine you register never receives it |
| `align` | array, optional | Nodes the author asked to share a row or a column. Only the `compass` engine reads it |

All lengths are in one unit. For SVG output the unit is the pixel.

### `LayoutNode`

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Unique among nodes and groups |
| `width`, `height` | `number` | The measured size of the node's box. Copy it into the model |
| `parent` | `string`, optional | The id of the group the node sits in |
| `shape` | `string`, optional | The name of the node's shape. The size already includes the shape |
| `span` | `number`, optional | How much of a side may be shared between edge ends |
| `anchorY` | `number`, optional | The height, down from the top of the box, where edges that enter from the left or right should meet it |
| `pin` | `{ x, y }`, optional | A centre the author fixed for the node. Read it only if your loader declares `supports: ['pin']` |
| `placement` | `LayoutPlacement`, optional | A row and column the author wrote for the `grid` engine, copied unchecked. Other engines ignore it |
| `order` | `number`, optional | The position of the item in the source among its siblings. Only the `grid` engine reads it |

### `LayoutEdge`

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Unique among edges |
| `source`, `target` | `string` | A node id or a group id. An edge may start and end at the same node |
| `minLen` | `number` | The least number of ranks the edge should span. A longer arrow in the source, such as `---->`, gives a larger value |
| `label` | `{ width, height }`, optional | The measured size of the edge's label, with the room the diagram wants around it |
| `startLabel`, `endLabel` | `{ width, height }`, optional | The measured size of a small label at the source or target end, such as a class multiplicity |
| `startMarker`, `endMarker` | `{ length, width }`, optional | The room a marker drawn at that end takes, such as a class diamond |
| `heads` | `{ source, target }`, optional | Which ends carry an arrowhead. Without it, only the target does |
| `sides` | `{ source?, target? }`, optional | The side of the box each end should use, when the author named one |
| `ports` | `{ source?, target? }`, optional | An exact point on a side for each end. Only the built-in engine reads it. With any other engine Mermaid adds the warning `LAYOUT_PORT_IGNORED` |
| `border` | `{ source?, target? }`, optional | Ends that meet the border of the node's group in place of the node. Only `compass` reads it |

### `LayoutGroup`

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | `string` | Unique among nodes and groups |
| `parent` | `string`, optional | The id of the enclosing group |
| `direction` | `Dir`, optional | A direction of its own for the group's content |
| `padding` | `{ top, right, bottom, left }` | The room between the group's border and its content. The title sits inside `padding.top`, or inside `padding.bottom` when `titlePosition` names the bottom. The diagram always puts the title's room in `padding.top`; Mermaid swaps top and bottom for a bottom title before it calls the engine, on a copy, so the engine reads the side the title is on |
| `title` | `{ width, height }`, optional | The measured size of the title |
| `titlePosition` | `'top-left'` to `'bottom-right'`, optional | Where the author asked for the title. One of the six positions, never `auto` (see below) |
| `algorithm` | `string`, optional | A layout algorithm the author named for this group, as written. An engine that cannot honour it ignores it |
| `placement`, `order` | optional | As on `LayoutNode`, for the `grid` engine |

**An `auto` title needs nothing from the engine.** An author can set a group's title position to `auto`. Mermaid places such a title itself, where it calls the engine, so an engine never receives `auto`. The diagram marks the group with `titleLadder` instead of `titlePosition`. The mark names the last place Mermaid may try: `'bottom-center'`, or `'top-right'` for a diagram that draws its titles only at the top. It is Mermaid's own: Mermaid removes it before it calls the engine, and an engine never sees it.

Mermaid first calls the engine with `titlePosition: 'top-left'` for every marked group. It then counts the edges that run through each title, after the engine has returned, so an engine that moves routes off titles itself, as the ELK plugin does, leaves less to count. Each marked group whose title is still crossed moves to the next place, `top-center`, then `top-right`, then `bottom-center`, and the engine is called again, at most four times in all. A group whose title, with its side padding, fills its frame has only one place at the top, so it moves straight to the last place of its mark. Mermaid keeps the first layout in which no marked title is crossed, or else the one with the fewest edges through any title, the earliest on a tie. It passes on only that layout's `ctx.warn` warnings.

To support `auto`, an engine does nothing beyond this contract: it honours `titlePosition` and `padding` as it would for a position the author wrote. Because it may be called several times for one render, it must be deterministic and keep no state, as the next section requires. An engine that ignores `titlePosition` returns the same title places for every position. Mermaid sees that after the second call and stops, so such an engine costs one extra layout and draws as it would without `auto`.

### `LayoutContext`

The second argument is optional. It is absent when a test calls the engine directly. Mermaid always passes `config` and `warn`.

| Field | Meaning |
| --- | --- |
| `config` | The resolved config of this render. If your loader carries a config fragment, your keys are at `ctx.config.<your section>` with defaults already merged in |
| `warn({ code, message })` | Adds a warning to the render's result. Use it to say what the engine ignored or could not do |
| `options` | A free record for callers that invoke the engine themselves. Mermaid does not set it |

## What an engine returns

### `LayoutModel`

| Field | Type | Meaning |
| --- | --- | --- |
| `width`, `height` | `number` | The size of the whole drawing, including `diagramPadding` |
| `nodes` | `Map<string, LayoutModelNode>` | One entry per node id: `{ x, y, width, height }` |
| `edges` | `Map<string, LayoutModelEdge>` | One entry per edge id |
| `groups` | `Map<string, LayoutModelGroup>` | One entry per group id: `{ x, y, width, height, title }` |
| `direction` | `Dir` | The direction the drawing has. Return `graph.direction` unless your engine turned the drawing |

The origin is the top-left corner of the drawing. `x` grows to the right and `y` grows downward. Every box is given by its **centre**, so a node covers `x - width / 2` to `x + width / 2`. A label position and a group's `title` are also centres.

### `LayoutModelEdge`

| Field | Type | Meaning |
| --- | --- | --- |
| `points` | `RoutePoint[]` | At least two points. The first lies on the source box and the last on the target box |
| `ports` | `{ source, target }` | The side of the source box the edge leaves by and the side of the target box it enters by: `'top'`, `'right'`, `'bottom'` or `'left'` |
| `label` | `{ x, y }` | Required when the input edge has a `label`. The centre of the label |
| `startLabel`, `endLabel` | `{ x, y }` | Required when the input edge has that label |
| `curve`, `radius` | optional | A curve the engine asks the diagram to draw the edge with, in place of the diagram's own |

A `RoutePoint` is `{ x, y, axis }`. `axis` says how the route runs into the point: `'v'` for vertically, `'h'` for horizontally. The diagram's renderer uses it to make edges leave and reach boxes square to their sides, so set it to match the segment that ends at the point.

The diagram draws the line through your points with its own curve and makes room for arrowheads itself. Return routes that end on the boxes.

## What an engine must guarantee

The function `validateLayout(graph, model)` in [`packages/core/src/layout/validate.ts`](../../core/src/layout/validate.ts) checks the contract and returns a list of problems, one string each. An empty list means the model is valid. These are the rules it checks:

- The drawing's `width` and `height` are finite and not negative.
- Every node, group and edge of the graph has an entry in the model.
- Every coordinate is a finite number.
- Every box lies inside the drawing, from 0 to `width` and from 0 to `height`.
- Every group contains its member nodes and member groups.
- Two boxes overlap only if one is a group that contains the other.
- Every route has at least two points, stays inside the drawing, starts at its source box and ends at its target box.
- Every label size in the input has a position in the output. A label does not overlap a node, and the labels of one edge do not overlap each other. End labels stay clear of other edges' labels.

The validator allows half a unit of rounding slack.

An engine must also behave as follows. The validator cannot check these, but the rest of the pipeline relies on them.

- **It is synchronous.** `renderSync` draws without waiting, so the engine function cannot return a promise. Load code and data in the loader, which is asynchronous, and keep the engine itself synchronous.
- **It is deterministic.** The same graph and config give the same model on every call and on every machine. Do not read the clock or use `Math.random()`. If your algorithm needs random numbers, use a generator with a fixed seed.
- **It keeps no state between renders.** Do not store results in module-level variables. A lint rule, `mermaid/no-module-state`, enforces this for `packages/layout-*/src` in this repository.
- **It does not need the DOM.** Mermaid renders in Node and in workers.
- **It treats the graph as input.** Build the model from new objects and leave the graph as you received it.
- **It always returns a model.** When the engine cannot place a graph, call the built-in engine and say so with a warning. `layered` is exported from `@mermaid-js/core/layout` for this. An exception thrown by an engine fails the whole render with a `MermaidError` whose code is `INTERNAL`.

Fields you do not support can be ignored. An engine that ignores `sides`, `span` or `titlePosition` still returns a valid model. Mermaid itself warns for the two cases it can detect: `LAYOUT_PORT_IGNORED` when the graph has edge ports and the engine is not the built-in one, and `LAYOUT_PIN_IGNORED` when the graph has pinned nodes and the loader does not declare `supports: ['pin']`.

## How text sizes arrive

The diagram measures before it calls the engine. For each label it asks the render's measurer for the size of the text in its font, with wrapping applied, adds the padding of the node's shape, and writes the result into `LayoutNode.width` and `height`, `LayoutEdge.label` and `LayoutGroup.title`. The flowchart does this in [`packages/diagram-flowchart/src/render/render.ts`](../../diagram-flowchart/src/render/render.ts) and the class diagram in [`packages/diagram-class/src/layout/index.ts`](../../diagram-class/src/layout/index.ts).

The engine therefore needs no font and no measurer. The sizes are final: the diagram draws each label at the size it measured, centred on the position you return. If your engine reserves too little room for a label, the label overlaps its neighbours and `validateLayout` reports it.

The measurer is chosen by the caller. In a browser it can measure with the page's fonts. With `initialize({ deterministic: true })` it uses built-in metric tables, which gives the same sizes on every machine. Use that setting in tests.

## How an engine is selected

The author or the integrator selects an engine by name with the `layout` config key:

```
---
config:
  layout: elk
---
flowchart LR
  A --> B
```

The key may be set at the top level of the config or inside a diagram's own section, and the more specific value wins. Without it the name is `layered`, or the default that the diagram plugin declares in its `layoutEngine.default`. A diagram plugin may also declare `layoutEngine.aliases`, which map names to other names before the lookup. Mindmap uses both: its default is `tree`.

```mermaid
flowchart TD
  name["Read the layout name from the config"] --> alias["Apply the diagram's aliases"]
  alias --> reg{"Is a loader registered under the name?"}
  reg -- "yes" --> loaded{"Is the engine loaded?"}
  loaded -- "yes" --> run["Call the engine"]
  loaded -- "no" --> load["Load it during prepare, then call it"]
  reg -- "no" --> warn["Add a warning"]
  warn --> fallback["Call the diagram's default engine"]
```

Mermaid looks the name up in this order: loaders passed to `registerLayoutLoaders`, loaders found by plugin discovery, then the engines that ship with Mermaid. A loader you register under a name therefore replaces a shipped engine of the same name.

What happens when the lookup fails or the engine is not ready:

| Situation | Result |
| --- | --- |
| No loader has the name | The diagram's default engine draws, and the result carries the warning `LAYOUT_UNKNOWN` |
| The name is `elk` or starts with `elk.` and no loader has it | The diagram's default engine draws, and the result carries `ELK_NOT_INSTALLED` |
| The name is `grid` or `tidy-tree` and no loader has it | The diagram's default engine draws, and the result carries `GRID_NOT_INSTALLED` or `TIDY_TREE_NOT_INSTALLED` |
| The loader is registered and the engine is not loaded yet | `render()` and `prepare()` load it first. `renderSync()` throws `NotLoadedError`, or with `placeholders: true` draws with the built-in engine and a `PLACEHOLDER` warning |
| The loader's promise rejects | The render fails with `MermaidError('INTERNAL')` and the loader's message. The next render tries the loader again |
| Text output (`format: 'ascii'`) | The built-in engine always lays out. Another name gives the warning `ASCII_DROPPED`, and its engine is not loaded |

## The built-in engine and the optional engines

| Engine names | Where the code is | When it loads |
| --- | --- | --- |
| `layered` (also `dagre`) | [`packages/core/src/layout/layered`](../../core/src/layout/layered) | With core. It is part of what every page loads |
| `tree`, `compass`, `swimlane` | [`packages/core/src/layout`](../../core/src/layout), one folder each | Mermaid imports each one the first time a diagram needs it. They need no registration |
| `elk` and `elk.<algorithm>` | [`packages/layout-elk`](../../layout-elk) | The integrator installs the package and registers its loaders. The engine and its dependency load the first time a diagram names an ELK layout |
| `grid` | [`packages/layout-grid`](../../layout-grid) | The integrator installs the package and registers its loaders. Loads the first time a diagram names `layout: grid` |
| `tidy-tree` | [`packages/layout-tidy-tree`](../../layout-tidy-tree) | The integrator installs the package and registers its loaders. Loads the first time a diagram names `layout: tidy-tree` |
| `tala` | [`packages/layout-tala`](../../layout-tala) | As ELK. The package is marked private and is not published to npm |

The built-in engine is the only one a page always pays for. It is the default, it is what text output uses, and it stands in when another engine is missing. Every other engine implements the same `LayoutEngine` type, and the only difference between them is where the code lives and what triggers the load. `tree` is reached only by diagram types that declare it as their default.

A new engine normally starts as an optional package. It can use a third-party library, it does not count against the size of core, and installing it changes nothing for diagrams that do not name it.

## A small engine

This engine places every node in one row and routes each edge above the row on a lane of its own. It is short enough to read in full, and it returns a model that passes `validateLayout`. It hands a graph with groups, edge labels or self-loops to the built-in engine and says so.

```ts
import {
  layered,
  type LayoutEngine,
  type LayoutModelEdge,
  type LayoutModelNode,
} from '@mermaid-js/core/layout';

/** Places every node in one row and routes each edge over the row, on a lane of its own. */
export const row: LayoutEngine = (graph, ctx) => {
  const unsupported =
    graph.groups.length > 0 ||
    graph.edges.some((e) => e.label || e.startLabel || e.endLabel || e.source === e.target);
  if (unsupported) {
    ctx?.warn?.({
      code: 'ROW_UNSUPPORTED',
      message: 'The row layout places no groups, edge labels or self-loops; layered is used.',
    });
    return layered(graph, ctx);
  }
  const pad = graph.diagramPadding ?? 0;
  const lanes = graph.edges.length * graph.spacing.edge;
  const tallest = Math.max(0, ...graph.nodes.map((n) => n.height));
  const middle = pad + lanes + tallest / 2;

  const nodes = new Map<string, LayoutModelNode>();
  let x = pad;
  for (const n of graph.nodes) {
    nodes.set(n.id, { x: x + n.width / 2, y: middle, width: n.width, height: n.height });
    x += n.width + graph.spacing.node;
  }
  const width = graph.nodes.length > 0 ? x - graph.spacing.node + pad : 2 * pad;

  const edges = new Map<string, LayoutModelEdge>();
  graph.edges.forEach((e, i) => {
    const from = nodes.get(e.source)!;
    const to = nodes.get(e.target)!;
    const lane = pad + i * graph.spacing.edge;
    edges.set(e.id, {
      points: [
        { x: from.x, y: from.y - from.height / 2, axis: 'v' },
        { x: from.x, y: lane, axis: 'v' },
        { x: to.x, y: lane, axis: 'h' },
        { x: to.x, y: to.y - to.height / 2, axis: 'v' },
      ],
      ports: { source: 'top', target: 'top' },
    });
  });

  return {
    width,
    height: pad + lanes + tallest + pad,
    nodes,
    edges,
    groups: new Map(),
    direction: graph.direction,
  };
};
```

Register it under a name and select it:

```ts
import { createMermaid } from 'mermaid';

const mermaid = createMermaid();
mermaid.registerLayoutLoaders([
  { name: 'row', loader: async () => (await import('./row.ts')).row },
]);

const { svg, warnings } = await mermaid.render(
  'd',
  '---\nconfig:\n  layout: row\n---\nflowchart LR\n  A --> B\n  B --> C\n  A --> C\n'
);
```

`loader()` returns a promise of the engine function, or of a module that exports it as `default` or as `layout`. `registerLayoutLoaders` is synchronous and loads nothing. The first `render()` or `prepare()` of a diagram that names `row` calls the loader.

## Worked example: `packages/layout-elk`

[`packages/layout-elk`](../../layout-elk) adapts the ELK layout library (`elkjs`) to the contract. It registers nine names, `elk` and eight `elk.<algorithm>` names. Read it in this order.

| File | What it does |
| --- | --- |
| [`package.json`](../../layout-elk/package.json) | Declares the entry points, the peer dependency on `@mermaid-js/core`, the `elkjs` dependency and the plugin manifest (the `mermaid` key) |
| [`src/index.ts`](../../layout-elk/src/index.ts) | The entry. Its default export is the array of loaders. Each loader's `loader()` does `await import('./adapter.ts')`, so the entry stays small and the engine and `elkjs` load on first use |
| [`src/plugin.ts`](../../layout-elk/src/plugin.ts) | The eager module named by the manifest's `config` field. Discovery imports it as soon as it finds the package. It re-exports only the config fragment and the extension |
| [`schema/config.fragment.yaml`](../../layout-elk/schema/config.fragment.yaml) | The schema of the `elk` config section. `pnpm gen:config` turns it into `src/generated/config-fragment.ts` |
| [`src/options.ts`](../../layout-elk/src/options.ts) | Reads the `elk` section from `ctx.config` |
| [`src/adapter.ts`](../../layout-elk/src/adapter.ts) | The engine. It converts the `LayoutGraph` to an ELK graph, runs ELK, and converts the result to a `LayoutModel` |
| [`src/sync.ts`](../../layout-elk/src/sync.ts) | Runs ELK synchronously |

Four things in it are worth copying.

**The engine is synchronous although the library is not.** `elkjs` offers a promise API meant for a Web Worker. An engine cannot wait for a promise, so `src/sync.ts` calls the library's algorithm code directly in the same thread. If the library you adapt only works asynchronously, do the asynchronous part (loading code, compiling WebAssembly, fetching data) inside the loader and keep the layout call itself synchronous.

**Every loader carries a config fragment.** The `config` member of each loader is the generated fragment. Mermaid learns the `elk.*` keys when the loaders are registered, before any engine is loaded, so a diagram that sets `elk.mergeEdges` gets no unknown-key warning. The engine reads the resolved values from `ctx.config.elk`.

**Every loader carries an extension.** The `extension` member is an extension plugin with a `postLayout` hook. Mermaid runs it only on renders that one of the package's names lays out. ELK uses it to report warnings: the engine records what it could not do, keyed by the render's config object in a `WeakMap`, and the hook passes those notes to `ctx.warn`. An engine can also call `ctx.warn` directly, as `@mermaid-js/layout-grid` does.

**It falls back instead of failing.** ELK's radial algorithm needs one tree: it lays out the tree of one root only and does not size a subgraph around its children. When a diagram that is not one tree selects `elk.radial`, the adapter calls core's `layered` and the result carries the warning `ELK_RADIAL_NOT_A_TREE`.

### What `packages/layout-tala` adds

[`packages/layout-tala`](../../layout-tala) is a port of an engine into TypeScript, with no third-party library at run time. It shows three things ELK does not.

- **Pinned nodes.** Its loader declares `supports: ['pin']`, and its manifest lists the same under `supports`. The engine keeps a node with `LayoutNode.pin` at that centre. Without the declaration Mermaid assumes the engine ignores pins and warns `LAYOUT_PIN_IGNORED`.
- **A work limit and validation of its own result.** The engine counts its work and stops at a limit, and it checks its own output before returning it. When the limit is passed or the result does not validate, it returns the built-in engine's model and records a warning (`TALA_WORK_LIMIT` or `TALA_FAILED`), so a failure of the engine never fails a render. An engine whose running time depends on the input in a way you cannot bound should do the same.
- **Notes without module state.** The notes for the `postLayout` hook live in [`src/adapter/notes.ts`](../../layout-tala/src/adapter/notes.ts) as a `const` `WeakMap` keyed by the render's config object, so nothing leaks from one render to the next.

## Creating `packages/layout-<name>`

The steps below add an optional engine named `<name>` to this repository. Copy `packages/layout-elk` as the starting point and remove what you do not need.

1. **Create the folder.** The files of a minimal package are:

   ```
   packages/layout-<name>/
     package.json
     tsconfig.json
     tsconfig.build.json
     README.md
     schema/config.fragment.yaml     (only if the engine has config keys)
     src/index.ts                    (entry: the loaders)
     src/plugin.ts                   (eager module for discovery)
     src/engine.ts                   (the engine; loaded lazily)
     src/engine.spec.ts
   ```

2. **Write `package.json`.** These fields matter:

   | Field | Value |
   | --- | --- |
   | `name` | `@mermaid-js/layout-<name>` |
   | `type`, `sideEffects` | `"module"` and `false` |
   | `exports` | `"."` and `"./plugin"`, each with three conditions: `mermaid-source` pointing at the `.ts` file under `src`, `types` and `default` pointing at the built files under `dist`. The workspace resolves packages to their sources through `mermaid-source` |
   | `files` | `["dist"]`, plus `THIRD_PARTY_NOTICES` if you have a runtime dependency |
   | `scripts` | `"build": "tsc -p tsconfig.build.json"` and `"typecheck": "tsc -p tsconfig.json"` |
   | `peerDependencies` | `"@mermaid-js/core": "workspace:*"` |
   | `devDependencies` | `"@mermaid-js/core": "workspace:^"` and `"mermaid": "workspace:*"` for the specs |
   | `dependencies` | Only a library the engine needs at run time, with an exact version |
   | `mermaid` | The plugin manifest, below |

   The manifest lets plugin discovery and the command line find the package without importing the engine:

   ```json
   "mermaid": {
     "plugin": "layout",
     "names": ["<name>"],
     "entry": "./dist/index.js",
     "config": "./dist/plugin.js"
   }
   ```

   `names` lists every layout name the package registers. `entry` is the module whose default export is the loader array. `config` is the eager module. Add `"supports": ["pin"]` if the engine places pinned nodes.

3. **Copy the two tsconfig files** from `packages/layout-elk`. `tsconfig.json` extends the root config and is used for type checking. `tsconfig.build.json` emits `dist` and excludes the specs.

4. **Write the engine in `src/engine.ts`.** Export the `LayoutEngine` function. Everything the engine needs goes in this module or in modules it imports: the algorithm, the reading and checking of engine-specific input, the warning texts.

5. **Write the entry, `src/index.ts`.** Import types only, plus the generated config fragment if you have one. Reach the engine through a dynamic `import()` inside `loader`:

   ```ts
   import type { LayoutEngine } from '@mermaid-js/core/layout';

   const layouts = [
     {
       name: '<name>',
       loader: async (): Promise<LayoutEngine> => (await import('./engine.ts')).engine,
     },
   ];

   export default layouts;
   ```

   Add `config`, `extension` and `supports` to the loader object as needed. The members are described in the [plugin maker's guide](./plugin-makers-guide.md#the-layout-engine-contract).

6. **Write `src/plugin.ts`** if the package has a config fragment or an extension. Export them as `config` and `extension`, as [`packages/layout-elk/src/plugin.ts`](../../layout-elk/src/plugin.ts) does. Do not import the engine from this module.

7. **Add config keys, if any.** Write `schema/config.fragment.yaml` with an `x-mermaid-fragment` id and your section under `properties`, following ELK's file. Run `pnpm gen:config`. It finds every `packages/*/schema/config.fragment.yaml`, writes `src/generated/config-fragment.ts` in your package and updates the config reference. Commit the generated files. Config keys in general are covered in the [plugin maker's guide](./plugin-makers-guide.md#config-and-theme-variables).

8. **Register the engine on the development pages.** Add the package to `devLayoutLoaders` in [`packages/dev/src/plugins.ts`](../../dev/src/plugins.ts) and to the dependencies in `packages/dev/package.json`, then run `pnpm install`. The development server (`pnpm dev`) then draws diagrams that name your layout.

9. **Do the repository bookkeeping.** A published package needs a row in [`tools/workspace/layout.spec.ts`](../../../tools/workspace/layout.spec.ts) and a line in the expected package list of [`tools/release/src/publish.spec.ts`](../../../tools/release/src/publish.spec.ts). A runtime dependency needs the maintainers' agreement first, then an entry in `THIRD_PARTY_ALLOWED` in [`tools/check-deps/check-deps.ts`](../../../tools/check-deps/check-deps.ts) and a `THIRD_PARTY_NOTICES` file in the package. Add a changeset with `pnpm changeset`.

10. **Open a pull request against `develop`.** [contributing.md](./contributing.md) describes the process.

### Keep engine code out of what every page loads

CI measures the compressed size of two bundles: core on its own, and the code a page loads to draw one flowchart. Both have a limit, because every user of Mermaid downloads that code whether or not they use your engine. An optional engine must add nothing to either.

Three rules follow from that.

- **The entry stays small.** `src/index.ts` and `src/plugin.ts` import types, the config fragment and nothing else. The engine is reached only through the dynamic `import()` in the loader. A static import of the engine from the entry would pull it into every page that registers the package.
- **Core does not know your package.** `pnpm check:deps` fails if `packages/core` imports or names an optional package. A diagram package must not import your engine either. If your engine needs a new field on the graph, the diagram copies what the author wrote into the graph without interpreting it, and your engine reads and checks it. `LayoutNode.placement` works this way: the flowchart copies the author's `row` and `column` as written, and `@mermaid-js/layout-grid` validates them—throwing a `MermaidError` for a bad coordinate or conflicting vertical alignments in a cell (items in one cell may have different horizontal alignments), and calling `ctx.warn` for unknown or extra placement ids.
- **Checks and warnings live with the engine.** Code that validates engine-specific input, or that decides whether the engine can handle a graph, belongs in the lazily loaded engine module. If it sat in the flowchart package, every flowchart would pay for it.

If your engine does need a change in `packages/core` or in a diagram package, that change counts against the limits. Measure before and after and state the difference in the pull request.

## Testing a layout

Test an engine at two levels: directly, with graphs you build by hand, and through the public API, with graphs that real diagram text produces. Both run in Node under Vitest.

### Check the contract with `validateLayout`

```ts
import { validateLayout, type LayoutGraph } from '@mermaid-js/core/layout';
import { expect, it } from 'vitest';
import { row } from './row.ts';

it('places two nodes and the edge between them', () => {
  const graph: LayoutGraph = {
    direction: 'LR',
    nodes: [
      { id: 'a', width: 40, height: 30 },
      { id: 'b', width: 60, height: 30 },
    ],
    edges: [{ id: 'e1', source: 'a', target: 'b', minLen: 1 }],
    groups: [],
    spacing: { node: 50, rank: 50, edge: 10 },
  };
  expect(validateLayout(graph, row(graph))).toEqual([]);
});
```

Hand-built graphs are the place to cover each input feature on its own: a group inside a group, an edge to a group, a self-loop, an edge label, every direction, an empty graph, a single node.

`@mermaid-js/core/layout` also exports three quality measures. They are not part of the contract, and `validateLayout` does not call them. Use them to compare two versions of an engine or to pin a result you are satisfied with.

| Function | Returns |
| --- | --- |
| `countCrossings(model)` | The number of places where two edge routes cross |
| `titleCrossings(graph, model)` | One message for each edge that runs through a group title |
| `boxCrossings(graph, model)` | One message for each edge that runs through a box it does not belong to |

### Test through the public API

Graphs from real diagram text carry what hand-built graphs miss: real label sizes, shapes, nested groups, markers. Register the engine on a fresh API object, wrap the loader so the test sees each graph and model, and render.

```ts
import { validateLayout, type LayoutGraph, type LayoutModel } from '@mermaid-js/core/layout';
import { createMermaid } from 'mermaid';
import { describe, expect, it } from 'vitest';
import { row } from './row.ts';

const TEXT = '---\nconfig:\n  layout: row\n---\nflowchart LR\n  A --> B\n  B --> C\n  A --> C\n';

/** A fresh API with the engine registered, recording each graph it gets and each model it returns. */
function api(laid: [LayoutGraph, LayoutModel][] = []) {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  m.registerLayoutLoaders([
    {
      name: 'row',
      loader: async () => (graph, ctx) => {
        const model = row(graph, ctx);
        laid.push([graph, model]);
        return model;
      },
    },
  ]);
  return m;
}

describe('row layout', () => {
  it('returns a valid model for a parsed flowchart', async () => {
    const laid: [LayoutGraph, LayoutModel][] = [];
    const r = await api(laid).render('d', TEXT);
    expect(r.warnings).toEqual([]);
    expect(laid).toHaveLength(1);
    for (const [graph, model] of laid) expect(validateLayout(graph, model)).toEqual([]);
  });

  it('draws the same bytes on a fresh API', async () => {
    expect((await api().render('d', TEXT)).svg).toBe((await api().render('d', TEXT)).svg);
  });

  it('draws synchronously once preloaded', async () => {
    const m = api();
    await m.preload({ types: ['flowchart'], layouts: ['row'] });
    expect(m.renderSync(TEXT, { id: 'd' }).svg).toBe((await api().render('d', TEXT)).svg);
  });

  it('falls back with a warning for a graph it cannot place', async () => {
    const r = await api().render('d', TEXT + '  subgraph S\n    D\n  end\n');
    expect(r.warnings.map((w) => w.code)).toEqual(['ROW_UNSUPPORTED']);
  });
});
```

The four tests are the minimum for any engine:

- **Valid output for parsed diagrams.** An empty `warnings` list also shows that the name was found. A `LAYOUT_UNKNOWN` warning means the built-in engine drew and your engine was never called.
- **Determinism.** Two fresh API objects give the same SVG string. This catches module state, random numbers and iteration over unordered data.
- **Synchronous rendering.** After `preload({ layouts: [...] })` or `prepare(text)`, `renderSync` gives the same output as `render`.
- **The fallback.** Each warning the engine can produce has a test that produces it.

[`packages/layout-elk/src/corpus.spec.ts`](../../layout-elk/src/corpus.spec.ts) applies the same pattern to many diagrams at once. It reads `.mmd` sources from [`e2e/diagrams`](../../../e2e/diagrams), renders each one with every ELK loader wrapped as above, and asserts `validateLayout` on every recorded pair. Do the same for your engine with the diagram types it supports. Keep the sources as `.mmd` files and do not paste diagram text into the spec as strings.

### Run only your package's checks

```bash
pnpm vitest run packages/layout-<name>
pnpm --filter @mermaid-js/layout-<name> typecheck
pnpm eslint --quiet packages/layout-<name>
```

Run `pnpm check:deps` after you change a `package.json` or add an import of another package. [testing.md](./testing.md) describes the other kinds of test in the repository, including the visual tests that draw every fixture in a browser.

> **If you know v12:** an engine no longer receives `LayoutData`, an SVG element and helper functions, and it no longer inserts nodes into the DOM to learn their size or sets `x` and `y` on the input. It receives measured sizes and returns a new model. It is also synchronous: asynchronous work moves into the loader. `registerLayoutLoaders` and the `{ name, loader }` shape are unchanged.

## Shipping it as a plugin outside this repository

The same code works as a package of your own. The contract is the `LayoutEngine` type and the `LayoutLoader` object, and both are public: the types come from `@mermaid-js/core/layout`, and `registerLayoutLoaders` is a method of the `mermaid` API object.

What changes outside the repository:

- Declare `@mermaid-js/core` as a peer dependency with the version range you tested, and import only from its public entry points. `validateLayout` and `layered` are public too, so the tests and the fallback above work unchanged.
- Build your own JavaScript into `dist`. The `mermaid-source` export condition is for this workspace only, so leave it out.
- Keep the plugin manifest in `package.json`. It lets `@mermaid-js/plugin-autoload` and the command line find your layout in an installed project.
- None of the bookkeeping in step 9 applies, and the size limits do not measure your package. The entry should still be small and the engine lazily loaded, because integrators pay for the entry on every page.
- Tell your users the one line that enables the layout: `mermaid.registerLayoutLoaders(layouts)`. Installing the package enables nothing by itself.

The [plugin maker's guide](./plugin-makers-guide.md) covers registration, discovery through manifests, config fragments, extension hooks and packaging for all kinds of plugin, including layout packages.
