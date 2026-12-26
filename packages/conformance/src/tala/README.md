# TALA goldens

<!-- cspell:ignore graphjson ovg testdata talalayout wasm Intn subnormals Hypot Autolayout -->

Goldens for the TypeScript port of D2's TALA layout engine (`@mermaid-js/layout-tala`, #1463, D783). The Go program in [tools/tala-oracle](../../../../tools/tala-oracle/README.md) writes everything in `generated/`. Never edit those files by hand. To regenerate, see that README: `go run .` in `tools/tala-oracle`, about two and a half minutes, byte-reproducible.

`goldens.spec.ts` checks that every file is present, unchanged since the oracle hashed it, and readable. The port is checked against the goldens by the specs beside it:

| Spec | Checks |
| --- | --- |
| `vectors.spec.ts` | Go's `math/rand` and `math`, bit for bit (#1465). The shape vectors are checked by `packages/layout-tala/src/shape/shape-vectors.spec.ts` (#1477). |
| `sort-vectors.spec.ts` | Go's sorts (`slices.SortFunc`, `sort.Slice`, `slices.Sort`), ties included (#1474). |
| `graphjson.spec.ts` | The graph JSON reader and writer, and the layout graph's clone, on every golden. |
| `stages.spec.ts` | The pipeline frame and every stage, alone and chained, through [the stage harness](#the-stage-harness); and that every stage has a case in which Go changes something. |
| `end-to-end.spec.ts` | The whole engine (#1479): every TALA golden (layout, ovg, regression), run from its input with its family's seed and runner, gives the oracle's output file byte for byte. |
| `selection.spec.ts` | Seeds, scoring and selection (#1479) against Go on [`overlay/selection.jsonl`](#overlayselectionjsonl): each default seed's penalty, area and result, the seed selected, and the selected result after each trial that follows; for the TALA cases also against `cases.json`. |
| `topology-preflight.spec.ts` | TALA's topology preflight (#1479) accepts every input, every output and every stage snapshot. |
| `ovg.spec.ts` | TALA's visibility graph against the routing snapshots of the stage cases, and the build guard's counts against the oracle's, through [the OVG harness](./harness/ovg-case.ts) (#1474). |
| `hierarchy-cases.spec.ts` | `PreprocessHierarchies` (#1468) on the [hierarchy cases](#hierarchycasejson), through the stage harness. |
| `refinement-cases.spec.ts` | `NodePlacement` and the placement refinement (#1472) on the [refinement cases](#refinementcasejson), through the stage harness. |
| `grouping-cases.spec.ts` | `PreprocessSequences` and `PreprocessClusters` (#1467) on the [grouping cases](#groupingcasejson), through the stage harness. |
| `postprocess-cases.spec.ts` | Route post-processing (#1477) on the [post-processing cases](#postprocesscasejson), through the stage harness. |
| `postprocess-built.spec.ts` | Route post-processing (#1477) on [built graphs](#routingpostprocess-builtjson) against Go: what no pipeline input decides. |
| `authored-cases.spec.ts` | Every ported stage, alone and chained, on the [authored cases](#authoredcasejson) (#1497): directions on the root and on containers, labelled edges, tables and containers in a hierarchy, compact spacing and loop clearance; and their OVGs and route search. |
| `oracle-inputs.spec.ts` | Every input the oracle copies from `tools/tala-oracle/inputs/` into `generated/` is byte-equal to its source (the commit hook formats the sources, so a copy can fall behind). |
| `compound-vector.spec.ts` | `PlaceCompound` against Go on laid-out graphs, [`vectors/compound.json`](#vectorscompoundjson) (#1497). |
| `tree-cases.spec.ts` | `PreprocessTrees` (#1469) on the [tree cases](#treescasejson), through the stage harness. |
| `packing-cases.spec.ts` | `BinPack` (#1473) on the [packing cases](#packingcasejson), through the stage harness. |
| `packing-pins.spec.ts` | `Pack` (#1473) on Go's [pin graphs](#overlaypacking-pinsjsonl): result, work units and geometry. |
| `route-search.spec.ts` | Route search on those OVGs: each flavor router's routes, distance and work against the oracle's, through [the route search harness](./harness/route-search-case.ts) (#1475). |
| `edge-routing.spec.ts` | The `EdgeRouting` stage (#1476) beyond `stages.spec.ts`: the OVGs it builds from its own split against the routing snapshots, and the stage on the [route cases](#routescasejson). |
| `reroutes.spec.ts` | The reroute of chosen edges on a laid-out graph, with and without node labels, through [the reroute harness](./harness/reroute-case.ts) (#1476). |
| `objectives.spec.ts` | The placement cost functions (#1470), on [objective values](#objectivescasejson) of every stage snapshot. |
| `label-cases.spec.ts` | `PlaceLabels` (#1478) and every other ported stage on the [label cases](#labelscasejson) and on the stage case where Go moves container labels: each stage alone, chained, the OVGs and the route search, and what each case is for (#1493). |
| `packages/layout-tala/src/label-vectors.spec.ts` | `GetPointOnRoute`, `ArrowheadTopLeft` and the label position tiers against [`vectors/label.json`](#vectorslabeljson), bit for bit (#1493). |
| `mermaid.spec.ts` | [Mermaid cases](#mermaid-cases): flowchart fixtures with `layout: tala`, their drawn edge ends, and the adapter's graphs as oracle input. |
| `mermaid-goldens.spec.ts` | [Mermaid goldens](#mermaid-cases): the plugin's selected layout of the adapter's graphs against the oracle's, byte for byte (#1480). |

All results come from d2 `411e9ce52`, Go 1.27.4, built with `-tags scheduler.none` for js/wasm. That is the path where Go's arithmetic matches JavaScript's (D774).

## Licence

This folder is one of the three places where MPL-2.0 code may be, with `@mermaid-js/layout-tala` and `tools/tala-oracle` (D818, approved by Knut on 2026-11-29). The conformance package is private and never published.

- `graphjson/deserialize.ts`, `representation.ts` and `serialize.ts` are ported from TALA's `internal/graphjson` and have the MPL-2.0 header. Every other `.ts` file is Mermaid's own, with an MIT note.
- `generated/` is MPL-2.0. 104 of its files are byte copies of TALA's test data (`internal/testdata`): the inputs and outputs of the `layout` family, the inputs and eight of the ten outputs of `ovg`, and the inputs of `regression`. The rest is what the oracle wrote by running TALA, most of it on those inputs.
- `overlay/*.json` and `*.jsonl` are what the oracle's overlay tests wrote from TALA's runs: MPL-2.0. `pins/*.mmd` and the READMEs are MIT.

`licence-headers.spec.ts` checks every file against this. A new `.ts` file needs one of the two headers and a blank line after it; a file of another kind needs a row there.

## Size

Stage snapshots 5.1 MB, authored cases 4.7 MB, label cases 0.5 MB, final layouts 1.3 MB, test vectors 4.0 MB (of them 2.9 MB for the shape code), route search records 0.7 MB, reroute records 0.1 MB, hierarchy and tree records 0.2 MB, packing records 0.5 MB, grouping records 0.2 MB, objective values and indexes 0.2 MB; `manifest.json` lists every file with its size.

## Graph JSON

`graphjson/` is the test-only port of TALA's `internal/graphjson`. The engine never imports it: nothing is serialized when a diagram is laid out.

```ts
import { marshal, unmarshal, serialize, deserialize, parseLossless } from './graphjson/index.ts';

const graph = unmarshal(text); // a layout graph from a golden's text
const json = serialize(graph); // a plain object with Go's keys, to compare with a parsed golden
const text2 = marshal(graph, 2); // text that TALA and the oracle read
```

`serialize` leaves out the keys Go leaves out (`omitempty`), so `expect(serialize(graph)).toStrictEqual(golden)` is an exact check. `deserialize` refuses a key it does not know, as Go's decoder does.

## The stage harness

`harness/stage-case.ts` checks one pipeline stage alone, on what the oracle recorded around it:

```ts
import { loadStageCase, runStageCase } from './harness/stage-case.ts';

const c = loadStageCase('layout/clusters');
const run = runStageCase(c, 5); // PreprocessClusters, on the oracle's state after stage 4
expect(run.actual).toStrictEqual(run.expected);
```

`runStageCase` builds a pipeline in the state the stage found it in (`pipelineBefore`): the graph after the stage before, both random streams advanced to where they were (`randomDraws`, `hierarchyRandomDraws`), and the pipeline's flags. It runs the stage and returns what the stage left beside what the oracle recorded: the graph JSON, the two stream offsets and the three flags. A stage that takes one random step too many fails on the offset, even when its graph is right.

A stage ticket does not call it. `stages.spec.ts` runs every stage of `packages/layout-tala/src/engine/stages/` on all nine cases. Call the harness yourself for a narrower test, or with a stage of your own as the third argument.

`pipelineAtInput` is the same for the entry before the first stage: the case's input file after the reset every layout starts with.

### Chained

`stages.spec.ts` also runs the stages **chained**: from each case's input, every stage on one pipeline, compared with the oracle after each (`runChain`). Nothing is reloaded between stages, so this is the check that sees state passed from one stage to the next outside graph JSON. It is the whole layout, with the oracle's state beside it after each stage; when an end-to-end golden differs (`end-to-end.spec.ts`), the first step that differs here names the stage.

### Evidence: a stage that does nothing must fail

Where the oracle's entry for a stage has `graph: null` and the same offsets and flags as the entry before, a stage that does nothing passes. So `stages.spec.ts` requires, for every stage, at least one case in which Go changed the graph, an offset or a flag. Five of the nine stage cases are there for that (see [`stages/<case>.json`](#stagescasejson)).

One stage has no such case in any pipeline input: `ShortcutEdgeRoutes` changes nothing in TALA's 84 inputs (the 62 cases, its 19 benchmark inputs and the 3 Mermaid inputs, each run through the stage runner, #1477) nor in 3,000 random inputs run through Go's pipeline (review of #1501). It is listed in `harness/unchanging-stages.ts`, and the spec accepts only that. For it the snapshot check proves nothing; its ported Go unit tests and Go's results on built graphs ([`routing/postprocess-built.json`](#routingpostprocess-builtjson)) are the proof. If a new case makes it change, the spec fails until it is taken off the list. The evidence check counts the compact records too ([`refinement/`](#refinementcasejson), [`postprocess/`](#postprocesscasejson)): `Crosshatch`, `SimplifyEdgeRoutes` and `ReorderDuplicates` change only in small random inputs, which `postprocess/` holds.

A stage that changes something in one case only is checked on that case only. Several stages do; the table under [`stages/<case>.json`](#stagescasejson) names them.

### Hidden state and preludes

Graph JSON does not hold all of a graph's state: a node's margin, padding and loop offsets, whether a label position was fixed by the caller, herd assignments, placement costs, what the hierarchy placement keeps between stages. A stage that reads such state, set by an earlier stage, does not find it in `pipelineBefore`.

Two stages leave hidden state that every later stage may read. The harness runs each alone at its own place for the case and carries what it left over to every later stage's pipeline, by node and edge id (`ALWAYS_NEEDED`, `carryHiddenState`). No ticket does anything for this. What it carries:

| Stage | Hidden state |
| --- | --- |
| `Preprocess` | each node's margin, padding, loop offsets and `separateLoopCorners`; whether a node label, an icon or an edge label position was fixed by the caller |
| `NodePlacement` | each node's herd assignment (`herdAssignment`): its side, value and paired nodes, an assignment shared by several nodes staying shared. `SwapStuff`, `AlignAxes`, `Equidistance` and `GapNormalization` read it through the transaction's checks |

`NodePlacement`'s own run gets `Preprocess`'s state first, as a later stage does. A case that is not a full stage file keeps the entries these runs start from (1 before `Preprocess`, 6 before `NodePlacement`) when its stages read that state; one that lacks such an entry (the route cases have no entry 6) gets no hidden state from that stage. Each stage's own run is kept for the case, so `NodePlacement` runs once per case and not before every later stage. Herd assignments are read only by placement code, so `NodePlacement`'s state is carried only to the stages up to `Dejitter` (`LAST_READER`); the routing, packing and labeling stages after it run without that run, which takes seconds on the benchmark inputs.

Nothing else is carried. A stage that reads other hidden state needs a prelude.

For any other hidden state, the stage's ticket adds a prelude, `harness/preludes/<stage>.ts`, named as the stage's file in `engine/stages/` is. `stages.spec.ts` finds it by its name; no list is edited.

```ts
// harness/preludes/bin-pack.ts
import type { StagePrelude } from '../stage-case.ts';

/** Stages whose hidden state BinPack reads. */
export const needs: StagePrelude['needs'] = ['Rescale'];

/** Optional: anything else, on the pipeline before the stage runs. */
export const prepare: StagePrelude['prepare'] = (pipeline, ctx, c, index) => {};
```

Each stage in `needs` runs alone at its own place, on the oracle's state before it, and its hidden state is carried over. This is close to what a layout does, not the same: a stage between the two may change hidden state again. The chained check is the exact one.

Every stage is ported (#1479), so a prelude's `needs` always run: the harness no longer has a stage that waits for another, nor one that passes through.

## Mermaid cases

`harness/mermaid-graphs.ts` renders a fixture of `e2e/diagrams/` with `tala` as the default layout, through `createMermaid().render()`, and records the `LayoutGraph` and the `LayoutModel` of each engine call.

- Every flowchart fixture of the PR tiers, and every fixture of the nightly tiers that names `layout: tala`, is laid out and checked with v13's layout invariants (`validateLayout`), and each edge end of its SVG is checked against the outline its node draws (`../flowchart-drawn.ts`, D785).
- **The Mermaid goldens (#1480, D785).** `tools/tala-oracle/inputs/mermaid/<case>.json` is the adapter's in pass for eleven chosen fixtures (`PINNED` in `mermaid.spec.ts`), written as graph JSON. `mermaid.spec.ts` fails when the adapter no longer writes them; update them with `pnpm vitest run packages/conformance/src/tala/mermaid.spec.ts -u`, then regenerate. The oracle lays each out as D2's `Layout` does, with the default seeds, the trials, the branch order and the route refinements (`_inject/root_oracle.go`), and writes `generated/mermaid/<case>.json` with the input copied beside it. `mermaid-goldens.spec.ts` checks that `selectLayout` gives that graph byte for byte. For a quick run of the Mermaid cases alone: `go run . -only mermaid -out <dir>` in `tools/tala-oracle`.

## Reading the JSON

- **Entity ids are 64-bit.** Some ids are above 2^53. Read them without loss: `parseLossless` of `graphjson/json.ts` turns them into `bigint` from the number's source text.
- **Floats are exact.** Go writes the shortest text that reads back to the same double, so `JSON.parse` gives the exact bits. Go writes exponents as `1e-07` where JavaScript writes `1e-7`. Compare parsed numbers, not text.

## Files

### `manifest.json`

The d2 module, version and commit, the Go version, the build tags, the platform, the stage cases, and every other file with its size and SHA-256.

### `cases.json`

One entry per case, in the order the oracle ran them: `family`, `name`, `seed` (a decimal string), `runner`, the `input` and `output` paths, `ovgSnapshots` for the ovg family, and `seeds`.

`seeds` has one entry per D2 default seed (1, 2, 3). Each is the result of `engine.Layout` with that seed, scored as D2's seed selection scores it: `penalty`, `area`, and `outputSha256`, the SHA-256 of the result in the same format as an output file. A seed that failed has `error` instead. `selection.spec.ts` checks them (#1479): `stringifyAsGo` of `graphjson/json.ts` writes a graph as Go's `json.MarshalIndent` does, map keys in byte order, so that the port's result can be hashed. The graphs are not kept, to save space.

### `<family>/<case>.input.json` and `<case>.output.json`

The families are TALA's own fixture folders (`internal/testdata`): `layout` (34 cases), `ovg` (10) and `regression` (18).

- The input is TALA's input file, byte for byte. It is TALA's graph JSON (`internal/graphjson`): nodes, edges, containers, directions and so on. The Mermaid adapter writes the same format for Mermaid goldens.
- The output is the graph after the layout, in the same format, indented by two spaces.

Each case runs with the seed and the runner of TALA's own test for that family:

| Family | Seed | Runner |
| --- | --- | --- |
| `layout` | 123 | `pipeline`: every stage of a new pipeline, no validation, no clone (`TestGraphs`) |
| `ovg` | 123 | `runLayout+snapshots`: `runLayout` with validation and routing snapshots (`TestBuildOVGFromGraph`) |
| `regression` | its own | `runLayout`: `runLayout` with validation (`TestAutolayoutRegression`) |

Every `layout` output is byte-equal to TALA's own `graph.exp.json`. The oracle checks that on each run.

### `stages/<case>.json`

The state after each pipeline stage, for nine cases.

| Case | Why it is here |
| --- | --- |
| `layout/basic_tree` | trees |
| `layout/clusters` | clusters |
| `layout/sequence` | sequences |
| `layout/hierarchy_subgraphs` | a hierarchy in containers |
| `layout/self_edges_large` | 38 edge labels and 24 self-loops: the only stage case in which `Preprocess`, `Dejitter`, `SwapEdgePorts`, `TraceEdgesToShapeBorder` and `PlaceLabels` change anything |
| `layout/dejitter_container` | the only one for `Transpose` and `OptimizeClusters` |
| `layout/hierarchy_container_no_crossings` | `PlaceLabels` moves nine container labels (#1493) |
| `regression/cluster_overlap` | the only one for `NudgeEdgeChannels` |
| `regression/cluster_overlap_2` | the only one for `FixClusterEdgeBranching` |

Every case runs through the stage runner (every stage of a new pipeline, no validation, no clone) with its own seed. For the two regression cases that gives the graph their own runner gives: the spec compares the last snapshot with the case's output file. A ported stage can then be tested alone: load the snapshot before it, run the stage, compare with the snapshot after it.

The file has `family`, `name`, `seed`, `input`, and `stages`, one stage per line. Entry `-1` is `Input`, the graph after the reset that `runAllStages` does before its first stage. Entries `0` to `36` follow `defaultPipelineStages` in `internal/engine/pipeline.go`. Each has:

- `index` and `name`;
- `randomDraws` and `hierarchyRandomDraws`: how many steps the pipeline's `math/rand` stream and the hierarchy placement's stream have taken so far. Both streams start from the case's seed, so a stage test can seed a stream and skip that many steps;
- `alignAxesNeeded`, `forceReroute`, `edgeRoutingComplete`: pipeline flags that later stages read;
- `graph`: the graph in TALA's graph JSON, or `null` when the stage left that JSON unchanged;
- `ovg`, on `EdgeRouting` stages: the routing snapshots that TALA's `storeSnapshots` option takes, one per routed subgraph, as TALA's OVG JSON.
- `ovgInputs`, beside `ovg`: what each snapshot's OVG was built from, by id: the subgraph's `nodes` and `edges` in its order and the `nearby` nodes of other subgraphs it routes round; and `guard`, the build guard's `work`, `nodes`, `edges` and `candidates` after that build (the subgraphs share one guard). The oracle builds each OVG from them before the stage runs and stops if one is not the stage's snapshot.
- `routeSearch`, beside `ovg`: what route search did on each snapshot's OVG (#1475), made on a clone of the graph before the stage, so the stage is not disturbed: `existing`, the tree and loop routes the coordinator made first; `edges`, the edges left to search, by id, in the subgraph's order; and `flavors`, one record for each flavor router in Go's order, with `flavor`, `before`, `setup` and `work` (the guard's work before the router was made, after, and after `generateRoutes`), `routes` (every route, the existing ones first, by edge and nodes), `distance` and `error`. A route's `nodes` are `{x, y, kind}`, with `kind` as in [the route search harness](./harness/route-search-case.ts).

The graph JSON does not hold all of a graph's state, such as placement costs, so a stage may change state that its entry does not show. The last non-null `graph` equals the case's output file.

### `labels/<case>.json`

Full stage files (the shape of [`stages/<case>.json`](#stagescasejson), with `ovgInputs` and `routeSearch`, without the routing snapshots `ovg`, which the OVG builder's lack of label state makes no evidence) for seven small inputs of the oracle's own, `tools/tala-oracle/inputs/labels/`, which have what TALA's 62 cases lack: no arrowhead label, no authored label position, one icon, and no unlocked edge label or non-zero percentage (#1493). Graph JSON cannot carry the last two: every layout starts with a reset that clears unlocked positions and percentages from each edge label that is not position-fixed, and graph JSON fixes none. They reach `PlaceLabels` only through tree placement, so `tree_edge_labels` is the case for them. Each input is copied beside its record as `<case>.input.json`. They are small on purpose: a file is about 35 to 120 KB. `label-cases.spec.ts` runs every ported stage alone on each, chains them, and checks the OVG build guards and the route search (`loadLabelCase`, `labelCaseNames`), and first that each case holds what it is there for, read from the oracle's `Input` entry (after the reset), not from the raw input.

| Case | What it has |
| --- | --- |
| `arrowhead_search` | a cyclic graph, no tree and no loop, so route search routes every edge: 14 edges, 11 with arrowhead labels (source, target and both; seven arrowhead kinds; four also with an edge label; one written reversed) |
| `hierarchy_arrowheads` | TALA's `simple_container_hierarchy` with arrowhead labels on its edges: the only golden whose route search runs the `TopDownLeftRight` flavor |
| `tree_captions_two`, `tree_captions_three` | a tree whose parent has two, then three captions at its end of the edges, one edge written reversed (`reversedForLayout`, the caption at the parent's source end): the tree caption fallback of routing's coordinator hands the captioned edges to the flavor routers (`obscuresOpposingTreeCaptions` runs for two, and finds one reversed caption; its selected routes are straight, so it returns at the one-bend check and the decision after it is not reached: the trees these inputs make lay their children out round the parent, not in a row) |
| `authored_node_labels` | nine authored node label positions (inside, outside), five authored icon positions and one unset, in a container too, with the directions `right` (root) and `up` (the container); every node has a label |
| `authored_edge_labels` | authored edge label positions (inside and outside), an edge label with no position, and arrowhead labels on three edges. No unlocked label: the reset clears it |
| `tree_edge_labels` | a tree with 7 labelled edges (an only child, three siblings, two edges written from the child to the parent, a branch with two children). Tree placement (`positionEdgeLabels`) gives them `UNLOCKED_MIDDLE` at 0.5, and `UNLOCKED_TOP` and `UNLOCKED_BOTTOM` with computed percentages, mirrored for the child-to-parent edges: the case that checks `PlaceLabels` and `searchUnlocked` on an unlocked position and a non-zero percentage |

An input with authored positions needs `Preprocess` for what graph JSON does not hold (whether a position was fixed by the caller); the harness carries that (`ALWAYS_NEEDED`). The inputs are written by hand and committed as they are: the oracle copies them byte for byte, so run Prettier on them before `go run .` and never after.

### `routes/<case>.json`

Route search records (#1475) for cases with what the stage cases lack. Tables: `ovg/sql_tables` (no edge at a column), and TALA's benchmark inputs `18tables` and `tables_slow_edge_routing` (66 and 58 edge ends at table columns), laid out as a `layout` case with seed 123. Self-loops on every shape: `layout/self_edges_all_shapes` (#1476), 22 nodes with three loops each, which the stage routes as 22 subgraphs, each round the nodes of others nearby. Adding them to the stage cases would check every ported stage on them too. The file has the shape of a stage file with only two entries for each routed `EdgeRouting` stage: the entry before it, whose `graph` is the graph the stage found (never `null`), and the stage's entry with `ovgInputs` and `routeSearch` but without the routing snapshots (`ovg`), which are left out for their size. It has the same two entries for `Preprocess` (#1476), so that the harness can run `Preprocess` alone and carry its hidden state over, as it does for a stage case: routing reads the loop offsets through each subgraph's bounds. `route-search.spec.ts` runs the route cases as it runs the stage cases, and `edge-routing.spec.ts` runs the `EdgeRouting` stage on them: the stage's entry holds the graph it left.

The oracle makes `routeSearch` on a clone of the graph. TALA's `Clone` leaves the loop offsets out, so the oracle copies them to the clone (#1476); without them a graph of many subgraphs with self-loops is searched on other OVGs than the stage's.

### `reroutes/<case>.json`

Reroute records (#1476), for [the reroute harness](./harness/reroute-case.ts). `graph` names the laid-out graph, relative to `generated/`: the output file of a TALA case (`layout/self_edges_large`: loops with labels; `layout/large_nested`: containers; `ovg/sql_tables`: tables), or `reroutes/<case>.graph.json`, a copy of a graph made by hand in `tools/tala-oracle/cases/`. No node label of TALA's testdata changes a route, so `node_label_detour` was made for that: an edge whose shortest way round an obstacle runs through another node's caption. The oracle stops unless the node labels change a route in every hand-made case.

`selections` has one record for each choice of edges: `select` (`all`, or `odd` for every second edge of the graph, so that the others keep their routes and kept loops reserve their corners), `edges` (their ids, in graph order), `guard` (the OVG build guard's `work`, `nodes`, `edges` and `candidates` after the reroute, which counts the OVG nodes and edges added for kept routes), `routes` (each rerouted edge's points) and `withoutNodeLabels` (the routes of the same reroute on the graph with every node label's text cleared). Each reroute starts from a fresh read of the graph and sets the cell size first, as `RouteEdges` does.

### `hierarchy/<case>.json`

`PreprocessHierarchies` records (#1468) for the six TALA inputs besides `layout/hierarchy_subgraphs` in which that stage changes something: `one_container`, `simple_container_hierarchy`, `hierarchy_4_levels_1_source`, `all_shapes`, `hierarchy_container_no_crossings` and `large_hierarchy` (6 to 20 hierarchy draws). Their full stage files would add about 4.4 MB. The file has the shape of a stage file with three entries, each with its graph (never `null`): after `PreprocessSequences`, so that the harness can run `Preprocess` for its hidden state; after `PreprocessTrees`, the state the stage finds; and the stage's own. `hierarchy-cases.spec.ts` runs the stage on each (`loadHierarchyCase`, `hierarchyCaseNames`).

### `trees/<case>.json`

`PreprocessTrees` records (#1469) for four TALA inputs besides the eight stage cases that take that stage through code the eight do not reach (found by running all 53 distinctly named inputs as stage cases and comparing the coverage of `trees/`): `dejitter_sequence`, `edge_balance_2`, `sql_tables` (where the stage leaves the graph as it is: its tables keep every node out of a tree) and `tree_sentinel_merge`. The file has the shape of a stage file with three entries, each with its graph (never `null`): after `PreprocessSequences` and after `Preprocess`, so that the harness can run `Preprocess` for its hidden state, and the stage's own. `tree-cases.spec.ts` runs the stage on each (`loadTreeCase`, `treeCaseNames`).

### `packing/<case>.json`

`BinPack` records (#1473) for seven TALA inputs besides the eight stage cases that take the stage through code the eight do not reach. All 53 distinctly named inputs were run as stage cases (`BinPack` matches on each, at both of its places) and the coverage of `packing/` compared: `simple_container_hierarchy` (packing beside a placed hierarchy, a routed container's shrink), `container_escape_7` (a square container's fit, a refused fit, moved leaves against fixed routes), `container_escape_6` (a diagonal route at a container), and `container_escape_2`, `large_nested`, `routing_through_center` and `self_edges_all_shapes` (branches of the same parts). The file has the shape of a stage file with six entries, each with its graph: 1 and 6, so that the harness can run `Preprocess` and `NodePlacement` for the hidden state it carries, and the entries before and after both `BinPack` stages (17 and 18, 31 and 32). `packing-cases.spec.ts` runs both stages on each (`loadPackingCase`, `packingCaseNames`).

### `overlay/packing-pins.jsonl`

Not the oracle's: Go's results on 103 random graphs from the overlay test `tools/tala-oracle/overlay/packing_pins_test.go.txt` (#1473, review of #1503), run by hand with FMA off (see the overlay README). `goldens.spec.ts` does not hash it. One JSON line per graph: `seed`, `mode` (`plain`, `pins`, `routed` or `broken`), `root` (a container id, or 0), `limit`, `fixLabels` and `fixIcons` (the nodes whose label or icon position is fixed), `before` (the graph JSON), `used`, `result` (`ok` or Go's error), `after` (every node's box in graph order, `null` when unplaced, and every route) and `stats` (what the graph has). `packing-pins.spec.ts` packs each and compares.

### `overlay/selection.jsonl`

Go's seed coordination and what follows it in TALA's `Layout` (#1479, D786), one JSON line per input, written by the overlay test `tools/tala-oracle/overlay/selection_differential_test.go.txt` (see that folder's README for the command). It is not made by the oracle program: the functions are in d2's root package, which the overlay test joins.

- `id`: the input file, from this folder: every TALA case (`generated/layout`, `ovg`, `regression`), the authored, label and post-processing inputs, the Mermaid adapter's graphs (`mermaid/generated/`, read from `generated/mermaid/` since #1480), and the random graphs of `overlay/selection/`.
- `seeds`: for each default seed (1, 2, 3), the result of `runLocalSeed`: `penalty`, `area`, `sha256` (of the result as `json.MarshalIndent` writes it, with no line feed at the end), and `horizontalSource` and `directionEligible`, what the seed's orientation trial recorded. A seed that failed has `error`.
- `trials`: for each seed that recorded an alternative, one run of `engine.Layout` under an orientation trial that turns (`turnSources` after a horizontal source, `distinctDirections` after a direction alternative), the run `considerPlacementAxes` makes for the selected seed: what the trial recorded (`sourceEligible`, `directionEligible`), the `sha256` of its graph and `sameAsSeed`, whether that is the seed's own graph. This is how the horizontal turn of a source container is compared as a graph and not only as kept or dropped.
- `steps`: the selected result after `seeds` (`runLocalSeeds`), `axes` (`considerPlacementAxes`), `compound` (`engine.CompoundCandidate`, kept when it scores better), then either `preserve` (`engine.PreserveCompoundRoutes`, when the compound candidate was taken) or `compact` (`considerCompactHierarchy`) and `loops` (`considerLoopClearance`, when the graph has 1 to 256 edges and at most 256 nodes). Each has the result's `seed`, `penalty`, `area`, `sha256`, `compact` (compact spacing was taken) and `changed` (the step replaced the result). Go's `evaluateSeedResult` leaves the seed of a compound candidate at 0, and so does the port.
- `error`: every seed failed, with Go's text.

`overlay/selection/*.json` are graphs in the format the Mermaid adapter writes, picked from 3,000 random ones (`tools/tala-oracle/overlay/selection_inputs.py`) because Go does something on them that no other input shows: the placement-axes trial replaces the result, a seed records a horizontal source or a direction alternative, the loop clearance replaces the result, or a seed fails. The whole 3,000 matched when #1479 was made; the spec's last test says what the kept ones must reach. The three `pipe_*.json` are the adapter's graphs of Go's own test of the horizontal turn, as a user would write it in Mermaid (review of #1509).

### `objectives/<case>.json`

For the nine stage cases: what TALA's placement cost functions (`internal/placementcost`, #1470) return for the graph of each stage snapshot. They have no stage of their own, so this is their check against Go on whole layouts. `objectives.spec.ts` reads each snapshot with `deserialize`, scores it with the port and compares every value to the bit.

The same file format scores final graphs, in `objectives/final-<case>.json` with `graphFile` naming the graph (`layout/large_nested`, `layout/self_edges_all_shapes`, and two benchmark inputs of TALA, `18tables` and `tables_slow_edge_routing`, laid out by the oracle with seed 123 and kept in `benchmark/`). No stage case has peer containers of one size or an edge between table columns, so without them `containerAlignmentCost` and `columnCrossingCost` would be 0 everywhere. Each node also gets `abductedColumnCrossingCost`: `columnCrossingCost` with one abduction for each of its edges that gives the edge its own ends, which runs the branch that reads an edge's abduction.

An entry is made for each stage entry whose `graph` is not `null` and whose nodes are all placed. It has:

- `options`, the four `EdgeLengthOptions` sets placement scores with, and `edgeLength`, `EdgeLength` of the graph for each;
- `graphEdgeCrossings`, `containerAlignmentCost`, `nodesSymmetry` (all nodes, no abductions) and `nodesEdgeLength` (all nodes, with node sizes);
- `nodes`, one record for each node in graph order: `id` (a decimal string), `nodeEdgeLength` (without sizes), `nodeEdgeLengthSized`, `nodeSymmetry` and `columnCrossingCost`.

The oracle scores each of the four `edgeLength` values on a fresh read of the snapshot and the rest on one shared read, in the order the spec scores them (the turn and crossing costs are derived on first use). The context cannot be cancelled, so Go runs its plain paths (D776). Hidden state that graph JSON does not hold (cluster abductions, herd fences) is absent, as it is after the stages that use it. Values are JSON numbers: Go writes the shortest text that reads back to the same double.

### `refinement/<case>.json`

Placement refinement records (#1472, from the review of #1498) for four TALA inputs that decide branches the stage cases leave undecided: `benchmark/18tables` at `AlignAxes` 10 and `Dejitter` 23 (the only input that runs the table deltas and tie rule of `alignAxes` and `Dejitter`'s sign flip along the move), `ovg/cluster_edge_balance` at 13 to 17 (the only one in which the third `AlignAxes`, index 14, changes the graph), `layout/dense` at 15 and 16 (`BalanceSymmetry` refuses uneven neighbours) and `regression/container_escape_6` at 23 (`Dejitter` refuses a moved end that would cross a node). The file has the shape of a stage file with only some entries, each with its graph: 1 and 6, the states `Preprocess` and `NodePlacement` start from, so that the harness can run both for the hidden state it carries; `NodePlacement`'s own entry 7; and for each stage checked, the entry before it and its own. `refinement-cases.spec.ts` runs every stage whose entry before it is kept, `NodePlacement` included (`loadRefinementCase`, `checkedIndexes`). The benchmark input is laid out as a `layout` case is, with seed 123.

### `grouping/<case>.json`

Discovery records (#1467) for seven TALA inputs besides the stage cases in which `PreprocessSequences` or `PreprocessClusters` reaches code the stage cases do not. They were found by running all 53 distinctly named inputs as stage cases (each of the four discovery stages, alone and chained, matched on every one) and comparing the coverage of `grouping/`: `tree-n-seq`, `regression/container_escape_7` and `dejitter_sequence` (parallel transitions between step rows, a step component of one, a sequence whose steps keep no edge), `large_nested`, `container_escape_2`, `self_edges_all_shapes` and `dense` (clusters in nested containers, of tall members, with labels and icons, beside a cluster vessel). The file has the shape of a stage file with four entries, each with its graph: 0 (`Prescale`, the state before `PreprocessSequences`), 1 (`PreprocessSequences`, also the state `Preprocess` starts from, so that the harness can run it for its hidden state), 4 (`PreprocessHierarchies`, the state before `PreprocessClusters`) and 5 (`PreprocessClusters`). `grouping-cases.spec.ts` runs both stages on each (`loadGroupingCase`, `groupingCaseNames`).

The discovery stages are also checked on built graphs: `packages/layout-tala/src/engine/discovery-differential.spec.ts` compares the port with Go on 3,000 random graphs (see `tools/tala-oracle/overlay/`).
### `postprocess/<case>.json`

Route post-processing records (#1477, from the review of #1501), in the shape of a refinement record: entries 1, 6 and 7 (for the hidden state of `Preprocess` and `NodePlacement`) and a run of post-processing entries, each with its graph. Five are small random inputs, the oracle's own `inputs/` (from the reviewer's 3,000 random pipeline runs), copied beside their record as `<name>.input.json`, entries 21 to 35: Go's `Crosshatch` changes the graph in `r03625_s7` and `r01985_s2`, `SimplifyEdgeRoutes` in `r03488_s1` and `ReorderDuplicates` in `r01075_s123` and `r03795_s1`, which no TALA input does. Three are TALA inputs, entries 24 to 35, that reach what the stage cases miss: `benchmark/tables_slow_edge_routing` (the fixed-port balance, channel nudging), `layout/routing_through_center` (port swaps, balance crossings) and `benchmark/us_map` (port swaps). `postprocess-cases.spec.ts` runs each ported stage alone on them and pins where Go changed something.

### `routing/postprocess-built.json`

For #1477: Go's results on built graphs for what no pipeline input decides. Each input of `tools/tala-oracle/built/postprocess.json` is a graph in TALA's graph JSON, one post-processing stage and `why`, what it decides. The oracle reads each graph with TALA's decoder, runs the stage twelve times and stops if the runs disagree (D780, D781), and writes the graph as Go's encoder writes it before the stage (`graph`), `ok` or Go's error (`result`), and the graph after the stage, or `null` when it left the graph as it was (`after`). The cases come from the reviewer's perturbed routed graphs and two-node pin graphs (23,349 graphs against Go), each chosen so that a mutant of the port that the stage cases and the other records let through fails here; a few are built by hand.

### `placement/refinement-built.json`

For #1472: Go's results on small built graphs for the refinement branches no TALA input decides. Each input of `tools/tala-oracle/built/refinement.json` is a graph (nodes with a container id, edges with a route) and one stage (`Dejitter`, `Swap`, `Align`, `Equidistance` after `ComputeCellSize`, `BalanceSymmetry` or `TransposeAll`), with `why`, the branch it decides. Twelve were chosen from the reviewer's random differential so that the mutant of each branch fails; two are built by hand (the review's diagonal edge, and a `Dejitter` move that makes its node less symmetrical). The oracle runs each twelve times and stops if the runs disagree, since a result that hangs on Go's map order is no evidence (D780). Each entry adds `result`, `after` (every node as x, y, width, height), `routes` and `work`, the units charged to the transaction guard. A built route's capacity is its length, so the units are the port's too (D777). `packages/layout-tala/src/placement/refinement-built.spec.ts` builds the same graphs and compares.

### `placement/cluster-flips.json`

For #1471: node placement's cluster optimization (`optimizeClusterWithRollback`, `cluster_optimization.go`), which Go tests only through the `OptimizeClusters` stage (#1472) and which no stage case reaches past its first test. Each entry is a small graph with one cluster (`TestFlipClustersGapReduce`'s and four variants: a flip alone, a flip a neighbour blocks, an alignment without a flip, a cluster already arranged), the input as nodes, edges, cluster members and vessel, then what Go left: `changed`, `error`, `arrangementAfter`, every node in id order as `after`, and `work`, the units charged to the transaction guard. `packages/layout-tala/src/placement/cluster-optimization.spec.ts` builds the same graphs and compares.

### `authored/<case>.json`

Cases that no TALA input stands for (#1497, from the review of #1494): the engine paths for `directions` (no input in any TALA family has one, so the transpose and mirror paths that Mermaid's `LR`, `RL` and `BT` take had no oracle evidence), and hierarchy features the eight stage cases do not reach. The inputs are written by hand or derived from TALA's `hierarchy_4_levels_1_source` (`zh4`), `hierarchy_subgraphs` (`zhs`) and `large_hierarchy` (`zlh`) in `tools/tala-oracle/inputs/authored/`, with `index.json` saying why each is there; the oracle copies each beside its record as `authored/<case>.input.json`. Each record is a full stage file, as `stages/<case>.json`, with seed 123 and a header `options`: Go's `CompactHierarchySpacing` and `LoopClearance` (`loops.EnableSeparateCorners` and `clearLoopRanks`), set on the pipeline as `runLayout` sets them. The stage harness builds its pipelines with the same options (`preparePipeline`).

| Cases | What they add |
| --- | --- |
| `zh4_*`, `zhs_*`, `zlh_*` (12) | The root direction right, up, left and down on the three hierarchies (`down` is also the default). The 14 inputs of the #1494 review. |
| `zh4_labels`, `zh4_labels_right` | A label on 9 of 26 edges of a hierarchy, top-down and left to right. |
| `wrap_*` (6) | The hierarchy inside a container `c`, with a direction on the root and another on `c`, in all combinations of the four. `wrap_zh4_labels_right_down` has labels; `wrap_zh4_left_left` has the same direction twice. |
| `nested_*` (2) | The hierarchy in a container `b` in a container `a`, each with its own direction (right, down, left; up, left, down): depth 2. |
| `turn_*` (4) | A root direction (`right`, `left`, `up`, `down`) over a container with no direction of its own, its interior a cycle of five (no hierarchy), the container a source of three edges to three nodes: what `flowchart` with a plain `subgraph` gives. In `up` and `down` the container turns (`placement/container-orientation.ts`, Go's `orientSourceInterior`). In `right` and `left` Go only proposes the turn to the selected-seed trial (`ctx.orientationTrial`, #1479), so these two show that nothing turns without it; the horizontal arms of the turn have no evidence until #1479. `turn_left` and `turn_down` have node labels. |
| `labels_*` (2) | A label on every node of a hierarchy in a horizontal direction (right, with an icon on one node; left): the label and icon branch of `transposeHierarchy`. |
| `tree_*`, `wrap_tree_*` (4) | `larger_tree` and `basic_tree` under `up` and `left`, on the root and on a container: the tree part of `mirrorAxes`. |
| `tables_*` (3) | Three nodes of `large_hierarchy` as tables of two columns, with edges ending at columns, top-down, up, and right with a label on every table edge and an edge with both ends at columns. |
| `compact_*` (4) | Compact hierarchy spacing, on its own and with labelled edges, in four directions. |
| `loops_*` (4) | Self-loops on five nodes, two on one, with loop clearance (`clearLoopRanks`), in four directions, with and without labels. `loops_zlh_left` also has compact spacing. |

Only `zh4_labels_right` and `wrap_zh4_left_left` keep the routing snapshots (each 0.8 MB). The second `EdgeRouting` routes what the first did, so it has `routingSameAs: 21` (the index of the entry holding the snapshots) and the loader (`harness/authored-case.ts`) gives it the same ones; the OVG and route search specs check both stages. In a hierarchy TALA's route search runs the single flavor `TopDownLeftRight` when the first node of the routed subgraph has a `Hierarchy`: no other golden runs it, and these two do, at both `EdgeRouting` stages. The harness checks that the options matter: the placement with them off does not match Go's.

### `vectors/compound.json`

Go's `hierarchy.PlaceCompound` (#1468, #1497), run on fresh reads of laid-out graphs. Its only caller is `engine.CompoundCandidate`, which runs after seed selection and gives it a new stream seeded with 0, not the pipeline's, so each record is one run with `rand.New(rand.NewSource(0))`. `cases`: `id`, `source` (a layout's output file, or `authored/<case>.json` whose last graph is read), `input` (the graph read, when it is an edit of the source: `wrap_zhs_right_down+oversized` makes the outer blocks 20,000 wide, so that the run draws 2 steps and then declines), `changed`, `randomDraws` (steps taken from the stream), `error` (empty) and `after`, the graph JSON after the call when it changed the graph. With the `-only authored` run the file has only the authored records. Five TALA layouts (`container_escape`, `dejitter_container`, `hierarchy_inside_containers`, `medium_length_chain`, `regression/path_not_found`) and the six `wrap_` cases change; `large_nested`, `simple_container_hierarchy` and the oversized one do not. Found by running it on all 62 layouts.

### `vectors/rand.json`

Go `math/rand` v1, for #1465. Every stream starts from `rand.New(rand.NewSource(seed))`.

- `streams`: `seed`, `op`, an optional `arg`, and `values`. The ops are `Int63`, `Uint64`, `Int31`, `Intn`, `Int31n`, `Int63n`, `Float64`, `Perm` and `Shuffle`. There are 15 seeds: zero, negative values, values beyond 32 bits, the extremes, 1, 2, 3, 123 and two regression seeds. `Intn`, `Int31n` and `Int63n` have one stream per bound in `arg`. `Perm` and `Shuffle` take the sizes in `arg` one after another from one stream; `Shuffle` starts from `[0, 1, …, n-1]`. Four `Int63` streams with `arg: "long"` have 1,500 values, which wraps the 607-word state twice.
- `mixed`: one stream per seed (1 and 123) that calls every method in a fixed order, 100 rounds.
- Values that can exceed 2^53 (`Int63`, `Uint64`, `Int63n`) are decimal strings. `Float64` values are IEEE 754 bits as 16 hex digits.

### `vectors/sort.json`

Go's sorts, for #1474. `cases`: records `{key, id}` with tying keys (random keys from small and large ranges, sorted, reversed, organ pipe, sawtooth and equal runs), distinct decreasing keys, which make `pdqsort` reverse a decreasing run, and McIlroy's adversary, whose keys keep the pivots bad until `pdqsort` falls back to heapsort; sorted by key with `slices.SortFunc`, `ids` being their order after the sort. The oracle checks that `sort.Slice` leaves the same order. `stable`: the same with `slices.SortStableFunc`, checked against `sort.SliceStable`. `inconsistent`: `slices.SortFunc` and `slices.SortStableFunc` with a comparison that is no order. `floats`: `slices.Sort` of floats with NaN and both zeros, as IEEE 754 bits. The vectors run every line of `xsort/`; two statements of `pdqsort.ts` are unreachable in Go too (the length guards of `breakPatterns` and `choosePivot`, which `pdqsort` only calls on more than 12 elements).

### `vectors/shape.json`

d2's shape code as TALA runs it, for #1477 (review of #1501), from the js/wasm build. One seeded stream (1477) makes every row; every float is its IEEE 754 bits in 16 hex digits.

- `bezier`: 3,000 rows of `geo.ComputeIntersections`: the cubic's four x and four y, the segment's two x and two y, then each intersection's x and y, unrounded. Most segments cross the curve (through a point of it, along an axis, or between two points of it, which gives two or three roots); some cubics are degenerate (collinear, repeated or flat control points). The cubic solver calls `Pow`, `Acos` and `Cos`; these rows are what tie it to go-math, since a trace rounds its result.
- `ellipse`: 2,000 rows of `(Ellipse).Intersections`: center, radii, segment, then every intersection, unrounded. Vertical and horizontal segments, chords, misses, circles and a zero radius.
- `traces`: `shape.TraceToShapeBorder` over all 24 types (nodeshape's and the empty one), for 450 boxes as d2's `outline_test.go` draws them: the type, the box, the border point and the previous point, then Go's result and the border point after the call (the trace cuts it to float32 in place). The shape is wrapped as TALA's `nodeshape.Shape` wraps it, so d2's border tracer is not reached and the `Perimeter()` search runs. Rows that leave the point where it was are kept for one box in eight.

`packages/layout-tala/src/shape/shape-vectors.spec.ts` checks the port against all three, bit for bit.

### `vectors/label.json`

The label geometry from the js/wasm build (#1493, `tools/tala-oracle/_inject/labels.go`), from one seeded stream (1493) over 60 routes of two to six points, with every float as its IEEE 754 bits in 16 hex digits. A native arm64 build differs from the port by one ulp in some arrowhead points (47 of 800 in the review of #1492), so these values must come from the js/wasm build.

- `routes`: the 60 routes, as x and y bits.
- `points`: `label.Position.GetPointOnRoute` for the twelve positions on an edge, one that is not on an edge (`OUTSIDE_LEFT_TOP`) and the unset one, on every route: the route, position, stroke width, percentage, width and height, Go's index, and the point (absent where Go returns nil). 840 rows.
- `arrowheads`: `labelgeom.ArrowheadTopLeft`, d2's `GetArrowheadLabelPosition` as TALA calls it, 480 rows: the route, whether it is the target end, the source and target arrowhead (all of d2target's, `none`, none and an unknown one), the label's width and height, the stroke width (`-1` for none) and the top-left point.
- `tiers`: the positions of each of the four preference tiers of every shape type (the 24 types of `nodeshape`, with the empty one) and the kind's `String()`.

`packages/layout-tala/src/label-vectors.spec.ts` checks the port against all of it, bit for bit.

### `vectors/math.json`

Go's `math` functions, for #1465: `Hypot`, `Pow`, `Atan2`, `Sin` and `Cos`, which TALA calls, and `Exp`, `Log`, `Log2`, `Acos`, `Mod` and `Round`. `Pow` calls `Exp` and `Log`, and TALA calls the rest too. `Nextafter` (#1475) has the cases of a binary function, with half its random cases stepping towards an infinity.

Each function has `name`, `arity` and `cases`. A case lists the arguments, then the result, each as IEEE 754 bits in 16 hex digits. The cases are edge values first (signed zeros, infinities, NaN, subnormals, the extremes, multiples of π, and the thresholds of `Exp` and of the sine argument reduction), taken pairwise for two-argument functions, then 400 random inputs at mixed scales. `Round` has 77 more at the end (review of #1509, when the port's `round` became `Math.trunc` arithmetic in place of BigInt): the neighbours of a half and of whole numbers, halves up to 2^52 - 0.5, 2^52 and 2^53 with their neighbours, subnormals, the extremes, the infinities and NaN, each with both signs.
