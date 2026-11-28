# TALA as a Mermaid layout plugin

<!-- cspell:ignore Terrastruct talalayout Intn Hypot hypot goroutines testdata xsort tala dejitter Dejitter Crosshatch crosshatch Gansner Koutsofios Bland nosched TinyGo binpack Binpack graphjson labelgeom nodeshape placementcost graphbounds layoutgraph typedpool ovg -->

Spec for porting D2's TALA layout engine to TypeScript as `@mermaid-js/layout-tala`. The scope was settled with Knut on 2026-11-28. Decisions: D770 (licence and package) and D771 (pins in core and their syntax). Both are drafts until merged.

TALA paths are relative to `d2/d2layouts/d2talalayout` at d2 commit `411e9ce52` (`d2lang/d2` master, 2026-11-27).

## What TALA is

TALA is D2's layout and edge-routing engine. Terrastruct released it under MPL-2.0, the licence of the D2 repository, in September 2026. Its `ARCHITECTURE.md` and `README.md` describe the boundaries. In short:

- **Size.** About 77,000 lines of Go without tests and 64,000 lines of tests. The largest packages are `internal/routing` (19.7k), `internal/layoutgraph` (14.7k), `internal/placement` (13.5k), `internal/placementcost` (5.2k), `internal/hierarchy` (4.9k) and `internal/packing` (4.0k).
- **Pipeline.** `internal/engine/pipeline.go` runs about 30 stages in a fixed order: prescale, sequence and tree preprocessing, node placement, cluster optimisation, axis alignment, symmetry balancing, equidistance, bin packing, rescale, edge routing, crosshatch, dejitter, a second routing pass, route simplification, port swapping, segment balancing, label placement, channel nudging, route shortcuts and normalisation.
- **Seeds.** A graph, options and a seed define one attempt. `Layout` runs the seeds (default `[1, 2, 3]`, at most 16), validates and scores each finished graph, and keeps the lowest penalty, then the smallest area. On an exact tie the later seed wins.
- **Randomness.** Go's `math/rand` (v1): `rand.New(rand.NewSource(seed))` in 186 places, mostly `Intn` (474 calls), plus `Float64`, `Perm` and `Shuffle`.
- **Floating point.** Ordinary arithmetic plus `math.Hypot` (15), `math.Pow` (17), `math.Atan2` (2), `math.Sin` and `math.Cos` (1 each).
- **Concurrency.** Seeds and route "flavors" run in goroutines. A `scheduler.none` build (`seeds_nosched.go`, `routing/flavors_nosched.go`) runs them one after another. TALA's determinism rules say the order must not change the result.
- **Hierarchy ranking.** Network simplex after Gansner, Koutsofios, North and Vo, with Bland's rule for degenerate pivots. It does not use the random stream.
- **Goldens.** `internal/testdata/layout/` holds 35 cases as `graph.input.json` and `graph.exp.json` pairs. `ovg/` (routing), `regression/` and `benchmark/` hold more.
- **D2 dependencies.** `lib/geo`, `lib/label`, `lib/shape` and `lib/xsort` are used inside the engine. `d2graph`, `d2target` and `d2compiler` are used only in the adapter and the tests.

## Scope

### Ported

All of `internal/` except `graphjson` and `testdata`:

- `engine`, `layoutgraph`, `graphbounds`, `grouping`, `proximity`, `trees`, `hierarchy`, `placement`, `placementcost`, `packing`, `loops`, `routing`, `labeling`, `quality`, `nodeshape`, `labelgeom`, `limits`, `invariant` and `typedpool` (or its TypeScript equivalent);
- seed coordination and selection from `layout.go` and `result.go`;
- the parts of D2's `lib/geo`, `lib/label`, `lib/shape` and `lib/xsort` that the engine uses.

That includes pins (`FixedTopLeft`, 109 uses across `placement`, `packing`, `hierarchy`, `routing`, `grouping`, `trees` and `proximity`) and near relations. Removing them would cost more than keeping them, and would break parity with goldens that go through those paths.

`graphjson` is ported as test-only code that reads the goldens.

### Not ported

The D2 adapter: `adapter*.go`, `patch.go`, `result_validate.go` and the `board_*.go`, `pinned_*.go`, `handoffs.go` and similar adapter-level special cases. A new Mermaid adapter replaces it. This drops:

- **ContinueBoard**, which lays out a board starting from the previous board's geometry for steps, scenarios and animated transitions. Mermaid has no boards.
- **RouteEdges**, which reroutes some edges while every node keeps its position (D2's editor uses it after a drag). Mermaid's layout contract has no such entry point.
- D2-only inputs: `near` keys between objects, grids, sequence diagrams inside a graph, step paint, icons and tooltips.

Each one can come back as its own ticket if a diagram type ever needs it. The adapter-level special cases (`pinned_frame.go`, `pinned_near.go` and the others) are checked one by one in ticket 12. A case that works on engine data, not on D2 records, can be kept.

## Licence

TALA is MPL-2.0. A TypeScript port is a derivative work: under MPL's file-level copyleft, each ported file stays MPL-2.0 and keeps its notice. Mixing MPL files with MIT files in one program is allowed.

See D770:

- `@mermaid-js/layout-tala` is licensed MPL-2.0 and has its own `LICENSE` file with the MPL text.
- Every ported source file starts with the MPL-2.0 notice header and names the TALA file it comes from.
- `check:licenses` (`tools/release/src/licenses.ts`) accepts MPL-2.0 for this package only. Every other package stays MIT, BSD-3-Clause or ISC.
- Nothing outside the package imports its sources, so no other package's licence changes.
- We also ask Terrastruct whether they would relicense the files or grant an exception. If they agree, the headers change and nothing else does.

This licence is the working assumption. It is not final until D770 is merged.

## How it plugs in

The plugin follows `layout-elk` (DESIGN §12, D177):

- **Manifest:** `"mermaid": { "plugin": "layout", "names": ["tala"], "entry": "./dist/index.js", "config": "./dist/plugin.js" }`.
- **Engine:** `LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel` (`packages/core/src/layout/types.ts:256`), synchronous (D172). The loader's dynamic import is the only asynchronous part.
- **Selection:** `layout: tala` in frontmatter, `%%{init}%%` or `initialize`. An unknown name still falls back to `layered` with `LAYOUT_UNKNOWN`.
- **Diagram types:** every plugin with `layoutKind: 'graph'` (flowchart, class, state, ER, requirement, usecase, agentflow), and mindmap and architecture when chosen explicitly. Flowchart is the acceptance gate. ASCII output keeps `layered` (D179).
- **Config:** a fragment schema `schema/config.fragment.yaml` with a `tala` section:
  - `seeds`: the list of seed integers, default `[1, 2, 3]`, 1 to 16 distinct entries;
  - `pins`: a map from node id to `{ x, y }` (see Pins).

  There is no concurrency option, since seeds run one after another.
- **Rules:** no module state (`mermaid/no-module-state`), no DOM, no clock, no `console`. Errors become diagnostics through the plugin's `extension`, as for ELK.
- **Dependencies:** the package depends only on `@mermaid-js/core` (as a peer). No third-party runtime dependency.

## The adapter boundary

The boundary is one pass in and one pass out (Q7 of the scoping session).

1. **In.** Turn each `LayoutGraph` string id into a dense integer once. Build TALA's `layoutgraph.Graph`: nodes with measured sizes, groups as containers, edges with label sizes and arrowheads, directions, pins.
2. **Run.** Each seed works on `layoutgraph.Clone` of the built graph. A direct copy, never a serialization.
3. **Out.** Write `LayoutModel` once, from the selected seed's graph: node centres, group boxes and title points, edge points, label centres, ports.

Three rules, written into the adapter's tests and the bench gate:

- No serialization on the runtime path: no JSON round trip and no `structuredClone`.
- No conversion per group, per stage or per seed beyond the one clone.
- Integer ids and array adjacency inside the engine. String ids appear only in the adapter.

The adapter's own cost is O(V+E) in each direction. Layout dominates: routing builds visibility graphs, and placement runs search loops. The bench gate (ticket 13) asserts that the in and out passes take a small share of the total on the largest fixture. A regression to per-group conversion fails that gate.

### Mapping

- **Shapes.** A table in the plugin maps each v13 shape to the nearest D2 shape that `nodeshape` knows: rectangle, square, oval, circle, diamond, hexagon, cylinder, queue, parallelogram, document, page, package, step, callout, stored data, person, cloud, text, class, table or image. Unknown shapes fall back to `rectangle`. A shape whose drawn outline differs from its TALA shape (stadium as `oval`, for example) gets a conformance check that edge ends lie on the drawn border.
- **Sizes.** Node and label sizes come from Mermaid's measurer, as for every layout. The engine never measures.
- **Direction.** `TD`, `LR`, `BT` and `RL`, and a group's `direction`, map to TALA's direction input.
- **Edges.** TALA routes at right angles. The plugin returns its points as they are, and the renderer applies the user's `curve`, as with ELK.
- **Ports.** TALA chooses the side each edge leaves and enters by. The adapter reports them in `LayoutModel` edge `ports`. A `LayoutEdge.sides` hint, if set, becomes a TALA port constraint where one exists. Otherwise it is ignored.

## Pins

Pinning places a node at a position the author chooses. TALA lays everything else out around it. Pins are in scope from the start (D771).

### Syntax

The syntax follows v12's grid layout (`docs/syntax/grid-layout.md` in v12), which places nodes with `row` and `column` in two ways:

- **Inline shape data**, in flowchart and agentflow: `A@{ x: 40, y: 120 }`. `x` and `y` are not used as shape-data keys today.
- **A config map**, for every type: `tala.pins: { A: { x: 40, y: 120 } }`.

If a node has both, the inline value wins, as with grid. Values are integer pixels in absolute diagram coordinates, also for a node inside a group. Negative values are allowed, as in D2.

**Meaning of `x` and `y`.** For now they are the node's top-left corner, as in TALA's `FixedTopLeft` and D2's `top` and `left`. This is the open item in D771, to be settled before beta: top-left matches D2, while the centre would match v13's `LayoutModel`. Changing it touches one function, so it costs nothing while v13 is in alpha.

### Core

- `LayoutNode` gains an optional `pin?: { x: number; y: number }`, the pinned centre in layout units. Using a centre keeps it consistent with `LayoutModel`.
- One helper in `packages/shared` turns syntax values into `pin`. It is the only code that knows whether `x` and `y` mean the corner or the centre. Every diagram type calls it when it builds its `LayoutGraph`.
- The TALA adapter turns `pin` back into a top-left corner from the node's measured size and sets `FixedTopLeft`.
- `LayoutLoader` (`packages/mermaid/src/registry.ts:88`) and the layout manifest gain `supports?: readonly 'pin'[]`. TALA declares `['pin']`.
- If a diagram has a pin and the chosen layout does not support pins, `draw-context` reports `LAYOUT_PIN_IGNORED` once per diagram. Engines have no warning channel, so the check sits where the layout is chosen. `layered`, `tree`, `compass` and `elk` ignore pins.

### Behaviour

Pins that overlap each other, or that put a node outside its group's bounds, behave as the TALA port does. The goldens decide; the spec does not add rules of its own.

## Parity

### Oracle

`tools/tala-oracle/` is a small Go program, run by hand with `go run`, pinned to d2 `411e9ce52` through `go.mod`. It is never published and CI never runs it, so CI needs no Go toolchain. It builds with `-tags scheduler.none`, so seeds and route flavors run one after another, in the order the port uses.

The oracle writes two sets of goldens, committed under `packages/conformance/src/tala/`:

1. **TALA's own cases.** Every `internal/testdata/layout`, `ovg` and `regression` input, run through the engine.
2. **Mermaid cases.** The `LayoutGraph` of chosen `e2e/diagrams/` fixtures, written as `graphjson` input by the new adapter's in pass, run through TALA, and the result kept.

Each golden also records snapshots after each pipeline stage, from the engine's existing `storeSnapshots` option. A ported stage is then checked on its own: input snapshot in, output snapshot compared. Snapshot goldens are kept for a small set of cases only, to keep their size down.

### Exactness

The target is exact output: bit-for-bit equal coordinates.

- **Random numbers.** Go's `math/rand` v1 is ported as is: the additive lagged Fibonacci source with its seeding table (`rngCooked`), and `Int63`, `Intn`, `Int31n`, `Float64`, `Perm` and `Shuffle`, with Go's exact algorithms. This lives inside the plugin, not in core.
- **Math functions.** `Hypot`, `Pow`, `Atan2`, `Sin` and `Cos` are ported from Go's pure-Go `math` package. JavaScript's `Math.hypot` and `Math.pow` are not specified to the last bit. Ticket 0 checks which implementation the oracle's platform uses (Go uses assembly for some functions on amd64), and the oracle runs on a platform where the pure-Go path is used.
- **Order of operations.** The port keeps Go's evaluation order. A refactoring that changes it is checked against the goldens like any other change.
- **Integers.** Go `int` and `int64` arithmetic in `limits` (checked arithmetic, work budgets) is ported with explicit range checks. Values beyond 2^53 cannot occur within TALA's caps; the port asserts that.

If a value still differs after this, it is accepted within ±0.5 px only where one of the five math functions is involved, and the spec's divergences list says which case and why.

### Invariants

Besides the goldens, each Mermaid golden is checked with v13's layout invariants: no node overlap, edge ends on node borders, no edge through an unrelated group, labels inside the diagram bounds.

## Code rules for the port

- Every v13 readability limit holds: complexity, function length, file length, nesting. `eslint-suppressions.json` gets no new entry. Long Go functions are split. The goldens check each split.
- The package layout follows TALA's: one folder per `internal/` package, the same dependency direction, and an eslint `import-boundaries` configuration (or a spec like TALA's package-boundary test) that enforces it.
- No module state. TALA's `typedpool` becomes per-call scratch storage owned by the engine run, not module-level pools.
- `context` cancellation becomes the work budget TALA already has in `limits`. There is no asynchronous cancellation: a run that exceeds its budget stops with a diagnostic, and the plugin falls back to `layered` with a warning.

## Gates

- **Size.** The package does not count against core's budget: `optional-size.spec.ts` keeps core byte-identical without it. It gets its own size cap in `packages/bench`.
- **Speed.** A ratio against `layered` on the bench corpus, plus the adapter-share ratio above. Timing tests assert ratios, never absolute times.
- **Numbers.** Both are measured on the first end-to-end slice (ticket 13) and reported to Knut before they are set. They are not guessed in this spec.
- **Seeds.** Seeds run one after another, so the default `[1, 2, 3]` costs about three single-seed runs. The default is kept for parity with D2 and revisited with the numbers from ticket 13.

## Tickets

One epic in `mermaid-js/mermaid-v13`. Each ticket is gated on its stage's goldens and runs the per-package check. Tickets are bottom-up. Tickets 6 and 8 are split further when they are ticketed.

| # | Ticket | Depends on |
| --- | --- | --- |
| 0 | `tools/tala-oracle`: Go program, `go.mod` pinned to `411e9ce52`, `scheduler.none` build, golden and snapshot writer. Port Go `math/rand` v1 and the five `math` functions, with exactness tests against the oracle. | — |
| 1 | Package skeleton (`packages/layout-tala`, LICENSE, manifest, config fragment, D770 licence check). Port `limits`, `invariant`, the `lib/geo`, `lib/label`, `lib/shape` and `lib/xsort` subsets, and `layoutgraph` with `Clone` and pin state (`FixedTopLeft`). | 0 |
| 2 | `hierarchy`: network-simplex ranking and layered placement, including pinned nodes. | 1 |
| 3 | `trees`: discovery, preprocessing and placement. | 1 |
| 4 | `grouping` and `proximity`: clusters, sequences, near, hubs and herds. | 1 |
| 5 | `placementcost`: candidate-geometry objective functions. | 1 |
| 6 | `placement`: general placement and refinement, with pins. Split by stage when ticketed. | 2, 3, 4, 5 |
| 7 | `packing`, `graphbounds` and `loops`: component and container packing around pins, self-loop routes. | 1 |
| 8 | `routing`: visibility graphs, path search, route cleanup and pinned obstacles. Split into visibility graph, search, flavors and cleanup when ticketed. | 2, 7 |
| 9 | `labeling`, `labelgeom` and `nodeshape`: node, edge and arrowhead labels, ports by shape. | 1 |
| 10 | `quality`: completed-layout scoring. | 9 |
| 11 | `engine` and seed selection: the pipeline in order, per-seed clones, selection by penalty, area and seed order. All TALA goldens pass. | 6, 7, 8, 9, 10 |
| 12 | Mermaid adapter and plugin: `LayoutGraph` in, `LayoutModel` out, shape table, directions, ports, review of the adapter-level special cases. Mermaid goldens pass. | 11 |
| 13 | Flowchart end to end: e2e fixtures under `e2e/diagrams/flowchart/` with `layout: tala`, the size and speed gates (numbers to Knut), and the dev explorer. | 12 |
| 14 | Pins in core (D771): `LayoutNode.pin`, the `packages/shared` helper, `LayoutLoader.supports`, `LAYOUT_PIN_IGNORED`. | — |
| 15 | Pin syntax: inline `@{ x, y }` in the flowchart and agentflow parsers (and their `./language` facets), and `tala.pins` for every graph type. Fixtures and docs. | 14, 12 |
| 16 | The other graph types with `layout: tala`: class, state, ER, requirement, usecase, agentflow, plus mindmap and architecture. One fixture each where none shows it. | 13 |

Tickets 14 and 15 change core and the parsers and do not wait for the port: 14 can land any time, and 15 lands once the plugin can honour pins.

A changeset (`patch`) goes with each ticket that changes a published package. The package's documentation page and its `v13/docs/migration/` note (a new feature, so no v12 divergence) come with ticket 13.

## Open items

- **D770** (licence): the working assumption is MPL-2.0 for this package. We also ask Terrastruct about relicensing.
- **D771** (pins): whether `x` and `y` mean the top-left corner or the centre, to be settled before beta.
- **Default seeds**: revisited with ticket 13's numbers.
- **Go math on the oracle's platform**: ticket 0 settles which platform gives the pure-Go results.
