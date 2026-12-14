## The grid layout

`layout: grid` moves out of `@mermaid-js/core` into its own optional layout package,
`@mermaid-js/layout-grid` (spec mermaid-js/mermaid-v13#1704). Register it with
`mermaid.registerLayoutLoaders(gridLayouts)`, or use `@mermaid-js/mermaid-max`, which registers it
for you. Without it, `layout: grid` falls back to the diagram's default engine with one
`GRID_NOT_INSTALLED` warning naming `@mermaid-js/layout-grid`, and `grid` config keys warn
`CONFIG_UNKNOWN_KEY`.

**For 13.0 beta users:** earlier 13.0 betas bundled `grid` inside `@mermaid-js/core` (subpath
`@mermaid-js/core/layout/grid`, D879) and loaded it automatically from `mermaid`. That subpath is
removed; install and register `@mermaid-js/layout-grid` (or switch to `@mermaid-js/mermaid-max`) to
keep using `layout: grid`.

Once `@mermaid-js/layout-grid` is registered, placements, the `grid` config section and its defaults
are v12's. See [layout-grid.md](./layout-grid.md). The same nodes share a row and a column, in the
same order, and groups hold the same members. Pixel positions and route shapes are v13's own.

Each difference below is marked for review at the merge of the grid port into `mermaid-v13`.

**Placement (D879).**

- **Only under grid, only at render.** A bad coordinate in front matter or a directive rejects
  the render only when `grid` lays the diagram out. v12 rejected it under every layout. It is
  rejected at `render()`, not at `mermaid.parse()`. Text output never runs grid, so it never
  rejects for a placement.
- **`__` keys.** Keys of `grid.placements` that start with `__` are dropped from every config
  source, `initialize()` included. v12 kept them in `initialize()`.
- **No unknown-key warning.** v12 warned of an unknown `@{ … }` key on a flowchart drawn with
  grid, such as `column 2` without its colon. v13 does not.
- **Warnings have codes.** v12's console warnings are `GRID_PLACEMENT_UNKNOWN_ID`,
  `GRID_PLACEMENT_EXTRA` and `CONFIG_UNKNOWN_KEY` in `RenderResult.warnings`.
- **Sibling subgraphs in document order.** v12 took a flowchart's sibling subgraphs last first.
  v13 takes them in source order, which v12's docs describe. This changes automatic cells, the
  stack order in a shared cell and one-axis placement. Accepted by the maintainer.
- **State notes.** In a state diagram, notes come after every state among their siblings, and a
  note on a nested state stays inside its composite. v12 put each note at its statement's place,
  in a group of its own at the top level.

**Routing (D877).**

- **One router.** v13 ports v12's sparse router only, not the template router v12 kept as its
  fallback. Routes agree where v12's rules decide them and may differ elsewhere.
- **A cramped side squeezes.** Where v12 threw `GRID_ROUTE_NOT_FOUND` for a side with too
  many edges for its 8 px lanes, v13 moves the ports closer together. Unrelated edges may then
  share a port. `GRID_ROUTE_NOT_FOUND` is left for an edge with no route at all, and is a
  `MermaidError('SEMANTIC')` whose diagnostic carries the code.
- **A spent budget.** The search counts work, not time. When one search or the whole layout runs
  out, that edge gets a direct route that is not checked and may cross a box, and the render
  warns `GRID_ROUTE_BUDGET_EXHAUSTED` once. Above 300,000 lattice crossings no edge is searched,
  and every edge gets the direct route. v12 validated its fallback and threw if it was invalid.
- **Labels.** An edge that can only be routed through another edge's label warns
  `GRID_ROUTE_THROUGH_LABEL`. v12 logged it without a code.
- **Labelled self-loops.** A labelled loop with no room beside its box is drawn as a "mast": out
  of the left or right side, past the box to the first clear level, with the label on a run of
  its own.
- **Group titles.** A title blocks its text plus 6 px, not the whole band across the group, so
  an edge can enter a group beside its title.
- **Large diagrams.** Above 50,000 lattice crossings, routes are searched on fewer lines and
  share lanes and ports more readily. Above 64 edges, a search turns first near its two boxes.

**Drawing (D878).**

- **Unknown curve.** An unknown `grid.curve` draws `rounded`, as in v12, and also warns
  `CURVE_UNKNOWN`.
- **`grid.edgeCornerRadius`** is new to the schema; v12 read it only under `grid`. Hops are
  core's line hops (D537), with `grid.lineHops` as the engine's key, default `arc`.
- **Architecture and JSON**, which had no grid layout in v12, can use it. JSON draws
  `grid.curve`; architecture keeps its own straight lines.
