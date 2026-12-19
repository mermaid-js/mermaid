# TALA as a Mermaid layout plugin

<!-- cspell:ignore coverpkg Terrastruct talalayout Intn Hypot hypot goroutines testdata xsort tala dejitter Dejitter Crosshatch crosshatch Gansner Koutsofios Bland nosched TinyGo binpack Binpack graphjson labelgeom nodeshape placementcost graphbounds layoutgraph typedpool ovg -->

Spec for porting D2's TALA layout engine to TypeScript as `@mermaid-js/layout-tala`. The scope was settled with Knut on 2026-11-28. Decisions: D783 (the package; licence settled before release), D784 (pins) and D772 (how the work runs: the integration branch and what escalates) and D773 (the model for each ticket). D774 (the oracle's platform) and D775 (the conventions the walking skeleton set) were made in the work and are marked for review at the final merge.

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

The D2 adapter: `adapter*.go`, `patch.go` and the `board_*.go`, `pinned_*.go`, `handoffs.go` and similar adapter-level special cases. (`result_validate.go` was on this list. It works on TALA's records and `evaluateSeedResult` runs it before a seed is scored, so #1479 ported it, with the trials of the selected seed that read TALA's records only: D786.) A new Mermaid adapter replaces it. This drops:

- **ContinueBoard**, which lays out a board starting from the previous board's geometry for steps, scenarios and animated transitions. Mermaid has no boards.
- **RouteEdges**, which reroutes some edges while every node keeps its position (D2's editor uses it after a drag). Mermaid's layout contract has no such entry point.
- D2-only inputs: `near` keys between objects, grids, sequence diagrams inside a graph, step paint, icons and tooltips.

Each one can come back as its own ticket if a diagram type ever needs it. The adapter-level special cases (`pinned_frame.go`, `pinned_near.go` and the others) are checked one by one in #1480. A case that works on engine data, not on D2 records, can be kept.

## Licence

TALA is MPL-2.0. The licence of the port is settled by Knut before release, and it does not block implementation (D783). Until then the package carries no licence file, no licence headers and no change to `check:licenses`. Each ported file names the TALA file it comes from, so that the decision can be applied file by file later.

Settled on 2026-11-29 (D818): the package is `MPL-2.0 AND BSD-3-Clause AND MIT`, file by file, with a `LICENSE` and a `NOTICE` (#1533).

## How it plugs in

The plugin follows `layout-elk` (DESIGN §12, D177):

- **Manifest:** `"mermaid": { "plugin": "layout", "names": ["tala"], "entry": "./dist/index.js", "config": "./dist/plugin.js" }`.
- **Engine:** `LayoutEngine = (graph: LayoutGraph, ctx?: LayoutContext) => LayoutModel` (`packages/core/src/layout/types.ts:256`), synchronous (D172). The loader's dynamic import is the only asynchronous part.
- **Selection:** `layout: tala` in frontmatter, `%%{init}%%` or `initialize`. An unknown name still falls back to `layered` with `LAYOUT_UNKNOWN`.
- **Diagram types:** every plugin with `layoutKind: 'graph'` (flowchart, class, state, ER, requirement, usecase, agentflow), and mindmap and architecture when chosen explicitly. Flowchart is the acceptance gate. ASCII output keeps `layered` (D179).
- **Config:** a fragment schema `schema/config.fragment.yaml` with a `tala` section:
  - `seeds`: the list of seed integers, default `[1, 2, 3]`, 1 to 16 distinct entries. The engine applies the default, not the schema (D775);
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

The adapter's own cost is O(V+E) in each direction. Layout dominates: routing builds visibility graphs, and placement runs search loops. The bench gate (#1466 measures it, #1480 sets it) asserts that the in and out passes take a small share of the total on the largest fixture. A regression to per-group conversion fails that gate.

### Mapping

- **Shapes.** A table in the plugin maps each v13 shape to the nearest D2 shape that `nodeshape` knows: rectangle, square, oval, circle, diamond, hexagon, cylinder, queue, parallelogram, document, page, package, step, callout, stored data, person, cloud, text, class, table or image. Unknown shapes fall back to `rectangle`. A shape whose drawn outline differs from its TALA shape (stadium as `oval`, for example) gets a conformance check that edge ends lie on the drawn border.
- **Sizes.** Node and label sizes come from Mermaid's measurer, as for every layout. The engine never measures.
- **Direction.** `TD`, `LR`, `BT` and `RL`, and a group's `direction`, map to TALA's direction input.
- **Edges.** TALA routes at right angles. The plugin returns its points as they are, and the renderer applies the user's `curve`, as with ELK.
- **Ports.** TALA chooses the side each edge leaves and enters by. The adapter reports them in `LayoutModel` edge `ports`. A `LayoutEdge.sides` hint, if set, becomes a TALA port constraint where one exists. Otherwise it is ignored.

## Pins

Pinning places a node at a position the author chooses. TALA lays everything else out around it. Pins are in scope from the start (D784).

### Syntax

The syntax follows v12's grid layout (`docs/syntax/grid-layout.md` in v12), which places nodes with `row` and `column` in two ways:

- **Inline shape data**, in flowchart and agentflow: `A@{ x: 40, y: 120 }`. `x` and `y` are not used as shape-data keys today.
- **A config map**, for every type: `tala.pins: { A: { x: 40, y: 120 } }`.

If a node has both, the inline value wins, as with grid. Values are integer pixels in absolute diagram coordinates, also for a node inside a group. Negative values are allowed, as in D2.

**Meaning of `x` and `y`.** For now they are the node's top-left corner, as in TALA's `FixedTopLeft` and D2's `top` and `left`. This is the open item in D784, to be settled before beta: top-left matches D2, while the centre would match v13's `LayoutModel`. Changing it touches one function, so it costs nothing while v13 is in alpha.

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

### Divergences

The list is empty (#1479, D786). With every stage ported and the engine run end to end:

- all 62 final layouts (`layout`, `ovg`, `regression`) are byte-equal to the oracle's output files, with the seed and the runner of each family (D774);
- the D2 default seeds (1, 2, 3) of the same cases give the oracle's penalty, area and result hash, 186 of 186;
- the selected result after each step that follows the seeds equals Go's on every input of `packages/conformance/src/tala/overlay/selection.jsonl`.

No case needs the ±0.5 px tolerance, so no spec applies one: a value that differs is a failure. The two places where Go's own result is not fixed by its code (a map's order, a slice's capacity) are in D780 and D781.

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
- **Numbers.** Both are measured on the walking skeleton (#1466) and again in #1480. #1480 sets the size cap at the measured size plus 10% and the speed ratio at the measured ratio plus 25%, and records both in a decision file (D772). They are not guessed in this spec.
- **Seeds.** Seeds run one after another, so the default `[1, 2, 3]` costs about three single-seed runs. The default is kept for parity with D2 and revisited with the numbers from #1480.

## Tickets

The epic is #1463. Its 20 tickets are sub-issues with GitHub blocking links. The sizes are lines of Go.

Slicing by input shape does not work: the pipeline runs every stage on every graph, so even a three-node chain reaches clustering, hierarchy, placement, packing and the OVG router. What makes the stages separate is the oracle's stage snapshots. Each stage is checked with input from the Go oracle, not from the TypeScript stage before it, so the stage tickets depend only on the walking skeleton and can run in parallel.

Engine-level goldens reach about 60% of TALA's statements (measured with `go test -tags scheduler.none -coverpkg` on the engine's golden tests, 2026-11-28): routing 59%, placement 70%, placementcost 80%, layoutgraph 70%, labeling 30%, quality 27%, loops 16%. The rest is guards and rare branches. Every stage ticket therefore also ports that code's Go unit tests.

| Ticket | Delivers | Blocked by | Model |
| --- | --- | --- | --- |
| #1464 | Go oracle and goldens, stage snapshots, test vectors | — | Opus |
| #1465 | Go `math/rand` v1 and `math` functions, bit-exact | #1464 | Sonnet |
| #1466 | Walking skeleton: `layout: tala` renders, the package (private), adapter, pipeline frame | #1465 | Fable |
| #1467 | Discovery: sequences, hubs, clusters (about 3.1k) | #1466 | Opus |
| #1468 | Hierarchy: ranking and layered placement (about 4.9k) | #1466 | Opus |
| #1469 | Trees (about 2.9k) | #1466 | Sonnet |
| #1470 | Placement cost functions (about 5.2k) | #1466 | Sonnet |
| #1471 | Node placement (about 5.5k) | #1470 | Opus |
| #1472 | Placement refinement (about 4k) | #1471 | Opus |
| #1473 | Packing (about 4.5k) | #1466 | Opus |
| #1474 | Routing: the visibility graph (about 3.9k) | #1466 | Opus |
| #1475 | Routing: route search (about 4.5k) | #1474 | Opus |
| #1476 | Routing: coordination and self-loops (about 4.9k) | #1475 | Fable |
| #1477 | Routing: post-processing (about 5k) | #1476 | Opus |
| #1478 | Labels and shape ports (about 3.5k) | #1466 | Opus |
| #1479 | Seeds, scoring, selection: every TALA golden exact | #1467–#1469, #1472, #1473, #1477, #1478 | Fable |
| #1480 | Flowchart with `layout: tala`, package published, gates set | #1479 | Opus |
| #1481 | Pins in core for every layout | D784 | Opus |
| #1482 | Pinned nodes with TALA | #1480, #1481 | Sonnet |
| #1483 | Other graph diagram types with TALA | #1480 | Sonnet |

The Model column is the ticket's `model:` label when the epic was cut. The label on GitHub decides, and it can move up a tier (D773).

### How a ticket is run

The coordinating session (on Opus) runs the epic. For each ticket on the frontier, that is open, unassigned, with every blocker closed:

1. Assign the ticket, then start an implementer agent with the model from the ticket's `model:` label (D773). Its brief points to the ticket, this spec, D783 to D773 and AGENTS.md. The implementer works in its own worktree on a branch from `feature/layout-tala`, and opens a PR to `feature/layout-tala` that resolves the ticket.
2. When the PR's CI is green, start a reviewer of the tier D773 names. It reviews the PR against the ticket's acceptance criteria and AGENTS.md, and the implementer, or a fresh one, fixes what it finds.
3. Merge the PR into `feature/layout-tala`, close the ticket, and comment with the model, any move up a tier and the number of attempts.
4. After two failed attempts at a tier, move the label up one tier and start over. A CI failure that two attempts at Fable cannot fix goes to Knut (D772).

Each ticket is worked in a fresh session and gets its own PR to the integration branch `feature/layout-tala` (D772). After #1466, at most two or three stage tickets run at a time on one machine.

## Open items

- **Licence** (D783): settled by Knut before release; settled in D818.
- **D784** (pins): whether `x` and `y` mean the top-left corner or the centre, to be settled before beta.
- **Default seeds**: revisited with the numbers from #1480.
- **Go math on the oracle's platform**: settled by D774. The oracle runs Go as `js/wasm`: arm64 fuses multiply-adds and amd64 uses assembly, so neither gives the pure-Go, unfused results.
