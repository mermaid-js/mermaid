# The grid layout

`layout: grid` puts each node and group in the row and column you give it, and fills the rest
of the grid in a fixed order. Edges are routed at right angles around nodes, groups and their
titles. It is the grid layout of Mermaid 12.3, designed and built by timmy-wright, re-implemented
for v13 as an optional layout plugin, `@mermaid-js/layout-grid` (D879, D877, D878, spec
mermaid-js/mermaid-v13#1704). Register it with `mermaid.registerLayoutLoaders(gridLayouts)` (or use
`@mermaid-js/mermaid-max`, which registers it automatically); without it, `layout: grid` falls back
to the diagram's default engine with a `GRID_NOT_INSTALLED` warning, and a page that never names it
does not load it.

"The `grid` engine" is this layout. "The cell grid" is something else: the character cells of
text output (`format: 'ascii'`).

```mermaid
---
config:
  layout: grid
---
flowchart TB
  A@{ row: 1, column: 1 } --> B@{ row: 1, column: 2 }
  B --> C@{ row: 2, column: 2 }
```

Every graph diagram can use it: flowchart, agentflow, state, class, ER, requirement, use case and
mindmap, which v12 supported, and architecture and JSON. Architecture draws its own straight
lines, so `grid.curve` and `grid.edgeCornerRadius` do not apply to it. Text output draws a grid diagram with
`layered` and warns `ASCII_DROPPED`, as for any other engine (D179).

## Placing items

### Inline, in flowchart and agentflow

A flowchart or agentflow node, or an expanded subgraph, takes four keys in its `@{ … }`:
`row`, `column`, `horizontalAlign` and `verticalAlign`.

```mermaid
---
config:
  layout: grid
---
flowchart TB
  A@{ row: 1, column: 1 }
  B@{ row: 2, column: 1 }
  C@{ row: 2, column: 2, horizontalAlign: right }
  A --> B --> C
```

### The placement map, for every type

`grid.placements` maps an id to a placement. The id is the one you write in the diagram: a
flowchart or state id, a class name, an ER entity, a requirement or element name, a use case
id, a mindmap node id.

```mermaid
---
config:
  layout: grid
  grid:
    placements:
      Draft: { row: 1, column: 1 }
      Review: { row: 1, column: 2 }
      Published: { row: 2, column: 2 }
---
stateDiagram-v2
  Draft --> Review
  Review --> Published
  Review --> Draft : changes requested
```

An id that occurs more than once (a mindmap node) takes an array, one entry per occurrence in
source order. Occurrences without an entry are placed automatically. Where inline data and the
map both set a key, the inline value wins.

### Coordinates

- A coordinate is any safe integer, `0` and negative values included. Anything else (a string,
  a fraction, `null`, an unsafe integer) rejects the render with `GRID_INVALID_COORDINATE`, which
  names the placement, the key and the value. Nothing is rounded or coerced.
- A coordinate names a track, not an offset: rows 1 and 100 with nothing between them are
  neighbours. Rows go top to bottom, columns left to right.
- Coordinates are local to the direct parent group: each group is a grid of its own, laid out
  from the innermost out.
- The diagram's direction (`TB`, `LR`, …) does not turn or mirror the grid.

### Automatic placement

1. Items with both coordinates take their cells first.
2. An item with only a `row` takes the first free column in that row, and the same for a
   `column`.
3. The rest fill the grid row by row, `grid.columns` wide, or `ceil(sqrt(n))` when it is 0.

Automatic placement starts at 1 on each axis whatever you placed explicitly, so use `0` or a
negative coordinate to put an item above or left of it. Siblings are taken in document order.

### Sharing a cell and alignment

Siblings with the same explicit cell stack vertically in declaration order, `grid.cellGap`
apart. `horizontalAlign` (`left`, `center`, `right`) applies to each item; `verticalAlign` (`top`,
`center`, `bottom`) to the whole stack in a cell. Items in one cell that ask for different
vertical alignments reject the render with `GRID_CELL_ALIGNMENT_CONFLICT`.

## Config

| Key | Default | Meaning |
| --- | --- | --- |
| `grid.placements` | `{}` | Placements by id, as above. |
| `grid.columns` | `0` | Width of automatic placement in columns; `0` picks `ceil(sqrt(n))`. |
| `grid.rowGap` | `50` | Between occupied rows. |
| `grid.columnGap` | `50` | Between occupied columns. |
| `grid.cellGap` | `20` | Between items stacked in one cell. |
| `grid.containerPadding` | `20` | The least padding inside a group. |
| `grid.titleGap` | `8` | Between a group's title and its grid. |
| `grid.horizontalAlign` | `center` | Default for items. |
| `grid.verticalAlign` | `center` | Default for cell stacks. |
| `grid.curve` | `rounded` | How every edge is drawn through its route. |
| `grid.edgeCornerRadius` | `5` | Corner radius of `rounded` edges, in px. |
| `grid.lineHops` | `arc` | Crossings drawn as arcs (`arc`), gaps (`gap`) or plain (`false`). |

A `grid` key that is none of these warns `CONFIG_UNKNOWN_KEY` when the grid engine lays the
diagram out. A value of the wrong kind falls back to its default, as in v12.

## Edges

Routes are horizontal and vertical runs that avoid nodes, groups that hold neither end, and
group titles. Parallel and reverse edges keep ports and lanes of their own where the side has
room. An edge label widens its cell so that it does not cover a node, and edges that run through
another edge's label are routed again around it.

### Curves and corner radius

`grid.curve` draws every edge under grid, self-loops included, whatever the edge's own curve
or the diagram type's `curve` key, as in v12. It takes any curve name the other `curve` keys take. An unknown name
warns `CURVE_UNKNOWN` and draws `rounded`. `linear` and the step curves keep to the route.
`rounded` keeps to it with corners of `grid.edgeCornerRadius`, smaller where a run is too short.
A radius of `0` draws right angles. The other curves smooth the route and may leave it, and they
are not checked against nodes.

```mermaid
---
config:
  layout: grid
  grid:
    curve: rounded
    edgeCornerRadius: 12
---
flowchart TB
  A@{ row: 1, column: 1 } --> B@{ row: 2, column: 2 }
```

### Line hops

Where two grid edges cross, an arc is drawn by default, so that a crossing is not read as a
join. `grid.lineHops` overrides the shared top-level `lineHops` key under grid, by D537's rule:

1. A top-level `lineHops: false` that you set turns hops off, under grid too.
2. Else `grid.lineHops`, if you set it.
3. Else a top-level `lineHops` you set.
4. Else grid's default, `arc`.

## Warnings and errors

Each warning is an entry in `RenderResult.warnings`; nothing is written to the console.

| Code | Kind | When |
| --- | --- | --- |
| `GRID_INVALID_COORDINATE` | error | A `row` or `column` is not a safe integer. |
| `GRID_CELL_ALIGNMENT_CONFLICT` | error | Items in one cell ask for different vertical alignments. |
| `GRID_ROUTE_NOT_FOUND` | error | An edge has no route around the boxes. |
| `GRID_PLACEMENT_UNKNOWN_ID` | warning | `grid.placements` names an id the diagram does not have. The diagram is drawn. |
| `GRID_PLACEMENT_EXTRA` | warning | A placement array has more entries than the id has occurrences. |
| `GRID_ROUTE_THROUGH_LABEL` | warning | An edge could only be routed through another edge's label. |
| `GRID_ROUTE_BUDGET_EXHAUSTED` | warning | The route search ran out of work; some edges are drawn on a direct route, which may cross a box. |
| `CONFIG_UNKNOWN_KEY` | warning | An unknown `grid.*` key. |
| `CURVE_UNKNOWN` | warning | An unknown `grid.curve`. |

The three errors reject the render with a `MermaidError` whose diagnostic carries the code. They
are raised at `render()`, where the engine runs, and not at `parse()`.

## Limits

Grid does not support row or column spans, in-cell layouts other than a vertical stack (use a
nested subgraph for a grid inside a cell), track alignment, absolute coordinates or manual
waypoints. It does not read pins (`tala.pins`, D784), edge sides or ports, or a group's
`algorithm`.

For what grid does differently from v12, see the migration notes,
[The grid layout](./MIGRATION.md#the-grid-layout).
