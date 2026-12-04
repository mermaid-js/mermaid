<!-- cspell:ignore Eades Kosaraju Nextafter gapreduction sizeless strconv Frexp Hypot Intn Ldexp Modf Trunc graphjson labelgeom nodeshape placementcost graphbounds layoutgraph typedpool xsort talalayout nosched iota omitempty Intersectable intersectable geomath atof -->

# @mermaid-js/layout-tala

A TypeScript port of D2's TALA layout engine (epic #1463, D783), as a Mermaid layout plugin: `layout: tala`. The spec is [v13/docs/research/layout-tala.md](../../v13/docs/research/layout-tala.md). The package is private until the final merge (D783, D772). It is under MPL-2.0, with Go's BSD-3-Clause and Mermaid's MIT for some files ([Licence](#licence), D818).

TALA paths below are relative to `d2/d2layouts/d2talalayout` at d2 commit `411e9ce52`.

## State

The port is complete. The plugin, the adapter, TALA's layout graph with its clone, and the pipeline frame with all 37 stages listed came with the walking skeleton (#1466). **All thirty-two stages are ported: `PreprocessSequences`, `PreprocessClusters`, `PreprocessHubs` and `CleanupStuff` (#1467), `PreprocessTrees` (#1469), `PreprocessHierarchies` (#1468), `PlaceLabels` (#1478), `Prescale`, `Preprocess`, `NodePlacement`, `GapNormalization` and `Rescale` (#1471), `EdgeRouting` (#1476), `SwapStuff`, `Transpose`, `AlignAxes`, `OptimizeClusters`, `BalanceSymmetry`, `Equidistance`, `Dejitter` and `Normalize` (#1472), the ten post-processing stages of routing (#1477), and `BinPack` (#1473).** **Since #1479 a render runs them all** (D775, D782, D786): `layout: tala` draws TALA's own layout, and the stand-in of the walking skeleton is gone. See [How a render runs](#how-a-render-runs).

The placement cost functions (#1470) are in, with what they read of `layoutgraph`. Node placement (#1471) calls them. See [Placement cost API](#placement-cost-api).

Node placement (#1471) is in: `placement/` holds `Prepare`, `Place` with its sizeless and sized optimizers, compaction, moves, the score memo and spatial index, pinned nodes and gap normalisation, and what they reach in `proximity/`, `grouping/`, `packing/` (`CombineSubgraphs`), `trees/` (`Place`) and `loops/` (`ComputeOffsets`). Its five stages match the oracle on all eight stage cases. See [Node placement API](#node-placement-api) and [D779](../../v13/docs/decisions/D779.md).

Placement refinement (#1472) is in: swaps, transposes, axis alignment, cluster optimization, symmetry balancing, equidistance, dejitter and normalization, the eight stages that refine node placement. They match the oracle on all eight stage cases. See [Placement refinement API](#placement-refinement-api).

Bin packing (#1473) is in: `packing/` packs the disconnected subgraphs of each container level, innermost first, round pinned nodes and the subgraphs that cannot move, before routing and after it. `BinPack` matches the oracle at both of its places on all eight stage cases, on all 53 distinctly named TALA inputs, and against Go on 1,603 random graphs, work units included. See [Packing](#packing).

The layout graph's transaction layer (#1488) is in: speculative operations, their checks and their rollback, with the container fit and the cluster and sequence syncs a commit runs. See [Transaction API](#transaction-api).

Routing's visibility graph (#1474) and route search (#1475) are in: `routing/` builds TALA's OVG, and it equals the oracle's routing snapshot on every subgraph of every EdgeRouting stage of the stage cases; each flavor router searches it and finds Go's routes, distance and work units on every one of those subgraphs and on the route cases: three with tables, two of them with edges at table columns, and one with self-loops on every shape. See [Routing](#routing).

Routing's coordination (#1476) is in: the `EdgeRouting` stage splits the graph, routes each subgraph's tree edges and self-loops by rule, runs the flavor routers on the rest and takes the shortest flavor's routes. Both of its runs match the oracle on all eight stage cases and on the four route cases. The coordinator of TALA's standalone router is ported and matches Go's reroutes, also where a node label changes a route. See [Coordination (#1476), for #1477](#coordination-1476-for-1477).

Routing's post-processing (#1477) is in: `Crosshatch`, `SimplifyEdgeRoutes`, `SwapEdgePorts`, `StraightEdgesFallback`, `BalanceEdgeSegments`, `FixClusterEdgeBranching`, `TraceEdgesToShapeBorder`, `ReorderDuplicates`, `NudgeEdgeChannels` and `ShortcutEdgeRoutes`, with d2's shape outlines and the part of `quality` they call (`Inspect`). All ten match the oracle on all eight stage cases, and on all 84 TALA inputs run as stage cases. See [Post-processing (#1477)](#post-processing-1477).

The hierarchy (#1468) is in: `hierarchy/` finds layered parts of a graph, ranks them by network simplex and places them. `PreprocessHierarchies` is registered and matches the oracle on all eight stage cases. See [Hierarchy](#hierarchy).

Discovery (#1467) is in: `grouping/` finds runs of steps (sequences) and interchangeable siblings (clusters) and puts a vessel in their place for node placement, `proximity/hubs.ts` finds hubs, and `Cleanup` puts the members back after placement. The four stages match the oracle on all eight stage cases, on all 53 TALA inputs run as stage cases, on seven more kept (`generated/grouping/`) and against Go on 3,000 random graphs that run every stage twice. See [Discovery](#discovery).

Trees (#1469) are in: `trees/` finds the parts of a graph that are trees, takes them out, and keeps the ones that branch. `PreprocessTrees` is registered and matches the oracle on all eight stage cases and on four more (`generated/trees/`). See [Trees](#trees).

The flowchart gate (#1480) is in: the rest of TALA's `Layout` that a Mermaid graph reaches (the branch order and the route refinements), every v13 shape in the adapter's table, edge ends on the outline the flowchart draws, the Mermaid goldens, and the size and speed gates. See [D785](../../v13/docs/decisions/D785.md) and [D787](../../v13/docs/decisions/D787.md).

Seeds, scoring and selection (#1479) are in: `quality/` scores a completed layout (`evaluateWithArea`), `layoutgraph/topology-preflight*.ts` is TALA's bounded graph preflight, which every stage that validates in Go now runs first, and `adapter/` runs each seed on its own clone, validates and scores its result, keeps the best, and gives it the trials of TALA's `Layout` that read TALA's own records: the placement axes, the compound candidate, compact hierarchy spacing and loop clearance. Every TALA golden matches end to end, byte for byte, with its family's seed and with the default seeds, and the selection matches Go step by step on 149 inputs (`overlay/selection.jsonl`) and on 3,600 random graphs. See [Seeds and selection](#seeds-and-selection) and [D786](../../v13/docs/decisions/D786.md).

Labels and shape ports (#1478) are in: `labeling/`, `labelgeom/`, the label half of `nodeshape/` and the edge label geometry of `layoutgraph/`. `PlaceLabels` is registered and matches the oracle on all eight stage cases. Oracle evidence for the label code (#1493): a ninth stage case where Go moves container labels, seven small inputs with arrowhead labels, authored positions, icons, tree captions and a tree with labelled edges, whose tree placement gives unlocked positions and percentages (`generated/labels/`), and Go's `GetPointOnRoute`, arrowhead label positions and position tiers as vectors; every ported stage matches on all of them, with no divergence. See [Label API](#label-api).

## Use

```ts
import talaLayouts from '@mermaid-js/layout-tala';
mermaid.registerLayoutLoaders(talaLayouts);
```

Installing the package does not enable it: register it as above. In Node, `@mermaid-js/plugin-autoload` also finds it through its `mermaid` manifest in `package.json`, as it finds `@mermaid-js/layout-elk`. The engine loads when a diagram first names `layout: tala`. Core is unchanged without the package.

| Config | Meaning |
| --- | --- |
| `tala.seeds` | The seeds, a list of 1 to 16 distinct integers. Without the key: 1, 2, 3. |

| Warning | When |
| --- | --- |
| `TALA_SEEDS_INVALID` | `tala.seeds` is empty, has more than 16 distinct seeds or more than 64 entries, or holds a value that is not an integer. The default seeds are used. |
| `TALA_WORK_LIMIT` | The render exceeded its shared deterministic work budget across all seeds and guards (200,000,000 units: D851), or every seed's run exceeded a per-stage work limit. The diagram is laid out by `layered`. |
| `TALA_FAILED` | Every seed's run found one of TALA's invariants broken (a drawing wider than 30,000, for example), panicked as Go does, or gave a result that does not validate; or the port stopped on an internal error, which the message names. `layered` lays the diagram out. |
| `TALA_INPUT` | The diagram is past the size a render takes (200 nodes and groups, 200 edges: D790, `adapter/size-cap.ts`), the graph is beyond TALA's limits (10,000 nodes, 50,000 edges; the topology preflight's bounds) or it is not a graph (a group inside itself). `layered` lays the diagram out. |

Pins (`LayoutNode.pin`) reach TALA's graph as `FixedTopLeft`, and the engine honours them: the loader and the manifest declare `supports: ['pin']` (#1479, D775), so a pinned diagram gets no `LAYOUT_PIN_IGNORED` from `mermaid` with `layout: tala`. When the engine falls back to `layered` (any of the warnings above), the pins are not placed, and the engine notes `LAYOUT_PIN_IGNORED` itself (#1515). `tala.pins` (#1482) pins nodes from the config. A seed whose run fails is left out and the others still decide; the warnings above are for a diagram on which every seed fails. The out pass moves the drawing to start at the origin, as D2 does, so a pin shows as the distance between pinned nodes: a diagram with one pinned node comes out as it would without the pin.

## Folders

One folder for each TALA `internal/` package and each D2 `lib/` package the engine uses, with the same name. A folder exists once something in it is ported.

| Folder | Ports | State |
| --- | --- | --- |
| `go-rand/` | Go `math/rand` v1 (`rand.go`, `rng.go` of Go 1.27.4) | done (#1465) |
| `go-math/` | Go's pure-Go `math`: `Hypot`, `Pow`, `Atan2`, `Sin`, `Cos` and what they call; `Nextafter` (#1475); `math/bits`: `bits.Len` (`bitsLen`, the one port of it) and the high word of a 32-bit product (`math-bits.ts`) | done (#1465) |
| `go-sort/` | Go's `slices`, `sort` and `cmp` (Go 1.27.4): `pdqsort` (`slices.SortFunc`, `slices.Sort`, `sort.Slice`, `sort.Float64s`), the stable sort (`slices.SortStableFunc`, `sort.SliceStable`), `sort.Search`, `cmp.Less` and `cmp.Compare` | done (#1474; a folder of its own since #1515) |
| `go-runtime/` | Go's runtime behaviour: `GoPanic`, thrown where Go panics (#1479, D786). Every folder may import it and it imports nothing | done |
| `geo/` | d2 `lib/geo`: point, box, orientation, route, `RelativePoint`, Bezier `At`, segment, unit normal; `IntersectionPoint` and `(*Box).Intersections` (#1475, `intersections.ts`); `Segment.Overlaps` (#1477, `segment.ts`); for the shape outlines (#1477): `Intersectable` with `(Segment).Intersections` (`intersectable.ts`), Bezier intersections (`bezier-intersections.ts`), the ellipse (`ellipse.ts`), the point and vector methods they use (`point-vector.ts`) | what the frame, the OVG, route search and the labels need |
| `label/` | d2 `lib/label`: the positions; `GetPointOnBox`, `IsOutside`, `IsBorder` (#1488, `geometry.ts`); `GetPointOnRoute`, `Mirrored`, `IsOnEdge` (#1478, `edge-positions.ts`); `IsEdgePosition` (#1475, same file) | what the engine needs; `Transposed` (#1468, `transposed.ts`); `ReserveBorderHalf` with the stage that calls it |
| `shape/` | d2 `lib/shape`: what a container fit asks of a shape (#1488, `fit.ts`) | done: `GetBox`, `GetInnerBox`, `GetInsidePlacement`, `GetDimensionsToFit`, `AspectRatio1`, `IsRectangular`, `LimitAR` for every kind; `StepWedgeWidth` is in `step.ts` (#1474). The outlines (#1477): every kind's outline (`outline-paths.ts`), `Perimeter` and `TraceToShapeBorder` (`trace.ts`), for routing's `TraceEdgesToShapeBorder` and, later, the root package's `step_connectors.go` (#1480); the SVG text and typed path commands are not ported, nothing draws |
| `svg/` | d2 `lib/svg`: `SvgPathContext` as the shape outlines draw with it (#1477, `path.ts`); only the perimeter, not the SVG text | what `shape/` needs |
| `limits/` | `internal/limits`: the work guard and TALA's ceilings | `work.go`; `optimization.go` (#1471: `OptimizationWorkGuard`, `shuffle`); `arithmetic.go` with the first stage that needs it |
| `invariant/` | `internal/invariant` | done |
| `nodeshape/` | `internal/nodeshape`: the shape kinds, their ports and label policy | done: kinds; ports and snap points (#1474: `ports.ts`, `snappoints.ts`); label tiers and `Kind.String` (#1478, `label-policy.ts`), `MirroredPortIndices` (#1478, in `ports.ts`), `TablePortIndex` (#1475, in `table.ts`) |
| `labelgeom/` | `internal/labelgeom`, with the part of d2's `d2target` it calls | done: `ArrowheadTopLeft` (#1478); `IconSize` (#1467, `icon.ts`), with d2target's `GetIconSize` |
| `labeling/` | `internal/labeling` | done (#1478), [API](#label-api) |
| `layoutgraph/` | `internal/layoutgraph`: graph, node, edge, cluster, sequence, tree, hierarchy, `Clone` | records and clone; the topology preflight (#1479: `topology-preflight*.ts`, Go's `Validate` and `ValidateSubgraphCombination`); what placement scoring reads (#1470, [list](#what-1470-added-to-layoutgraph)); what else routing reads (`node-routing.ts`, #1474, beside `node-geometry.ts`; `routing-access.ts`, #1475: the ports by side, center and mirrored ports, an edge's duplicates, styles and arrowheads); transactions (#1488, [API](#transaction-api)), the rest with the stages ([rule](#shared-code-in-layoutgraph)) |
| `placementcost/` | `internal/placementcost`: the objectives that compare candidate geometry | done (#1470), [API](#placement-cost-api) |
| `grouping/` | `internal/grouping` | done: `ResetClusters` (#1466); `join.go` and `PaddingBetween` (#1471); the rest (#1467, [Discovery](#discovery)) |
| `placement/` | `internal/placement` | done: node placement (#1471, [API](#node-placement-api)) and its refinement (#1472, [API](#placement-refinement-api)) |
| `proximity/` | `internal/proximity` | done: `common_uncle.go`, `nears.go` and `herding.go` (#1471); `hubs.go` (#1467, `hubs.ts`) |
| `packing/` | `internal/packing` | done: #1471 ported `combine.go`, `combine_snapshot.go`, `snapshot.go`, `captionTile` and `binPackOrderedNears`; #1473 the rest ([Packing](#packing)), and the test of `combineSubgraphs`' rollback |
| `trees/` | `internal/trees` | done. #1471: all of `geometry.go`, `types.go` and `traversal.go`, and `Place` with what it calls. #1469: `Preprocess` (`treesPreprocess`), `preprocessTreesWithWorkLimit`, `putBackNonBranchingTrees` (`layout.ts`), `extractTrees`, `extractTreesInContainer` and `handleTreeSubgraph` (`layout-extract.ts`) and the rest of `preprocess_helpers.go` (`preprocess-helpers.ts`). Both run Go's `layoutgraph.Validate` preflight first (#1479) |
| `loops/` | `internal/loops` | done (#1471; `Route`, `RouteSelected` and `EnableSeparateCorners` with #1476). `enableSeparateCorners` is called for the engine's `LoopClearance` option, which the loop-clearance trial of the selected seed sets (#1479) |
| `hierarchy/` | `internal/hierarchy` | done (#1468, [Hierarchy](#hierarchy)), without `handoffs.go` and `centered_branches.go` (D778) |
| `routing/` | `internal/routing` | the visibility graph (#1474), route search (#1475), coordination with the `EdgeRouting` stage (#1476) and post-processing (#1477) ([Routing](#routing)); the `selected_routes.go` family, which the root package calls after seed selection (#1480). `tree_caption_lanes.go` is not ported (D785) |
| `graphbounds/` | `internal/graphbounds` | done (#1476, for the stage's choice of nearby nodes): `nodeBoundingBox`, `nodesBoundingBox` (Go's `BoundingBox`), `fixedBoundingBox`, `BodyExtrema`. Bin packing (#1473) uses them as its own `pack…BoundingBox` (`packing/bounds.ts`) |
| `xsort/` | d2 `lib/xsort`: `Func`, `Ordered` and `StableFunc`, three wrappers over Go's sorts in `go-sort/` | done (#1474) |
| `engine/` | `internal/engine`: the pipeline | done: the frame, one file for each stage in `engine/stages/`, `Layout` and `runLayout` (`layout.ts`), `CompoundCandidate` (`compound-candidate.ts`) and `PreserveCompoundRoutes` (`compound-routes.ts`, #1479) |
| `quality/` | `internal/quality` | done: `Inspect` with what it reaches (#1477: `inspection*.ts`, `crossings.ts`, `evaluation-guard.ts`, `loop-inspection.ts`); the completed-layout score (#1479: `scoring.ts`, `score.ts`, `label-scoring.ts`, `shared-segments.ts`, the box helpers of `labels.ts`, and `units.ts` for the units of a failed pass) |
| `adapter/` | the Mermaid adapter, in place of TALA's root package, and what of the root package works on TALA's records (#1479, #1480, [Seeds and selection](#seeds-and-selection)) | in pass, out pass (with `box-ends.ts`, which puts each edge end on its node's box, D785), engine, the size a render takes (`size-cap.ts`, D790), the shape table (`shapes.ts`); seeds and selection (`seeds.ts`, `select.ts`, `seed-result.ts`), result validation (`result-validate.ts`), the selected seed's trials (`placement-axes.ts`, `direction-agreement.ts`, `compact-hierarchy.ts`, `loop-clearance.ts`), the branch order (`branch-slots.ts`) and the route refinements (`selected-routes.ts`) (#1480) |

Still to come, each with the ticket that ports it: `typedpool` (as per-run scratch, never module state), and the rest of the folders above.

`graphjson` is not in this package. It is test-only and lives in `packages/conformance/src/tala/graphjson/`.

### Placement cost API

`placementcost/` (#1470) is what node placement (#1471) and the stages after it (#1472) call. Import from `./placementcost/index.ts` relatively, from inside the package (the subpath `@mermaid-js/layout-tala/placementcost` is for specs in other packages). Every function is Go's, with its name in camelCase.

```ts
import {
  edgeLength, graphEdgeCrossings, containerAlignmentCost, // a whole graph
  nodeEdgeLength, nodesEdgeLength,                        // one node's edges, or a list of nodes
  nodeSymmetry, nodesSymmetry, columnCrossingCost, axisScore,
  newNodeEdgeLengthScorer, newNodeEdgeLengthSweepScorer,  // one node, many candidate positions
  newEdgeLengthSession,                                   // the whole graph, many trial moves
  IDEAL_GAP_SIZE, SIDE_EDGE_SPACING,
} from './placementcost/index.ts';
import type { EdgeLengthOptions } from './placementcost/index.ts';
```

- **No context, no error return.** Go's scoring functions take a `ctx` and return `(value, error)`: the error is only cancellation. The port has no cancellation, so they take no context and return the value. A broken invariant (a node without a position where Go would dereference it) throws, as Go panics.
- **Options.** `EdgeLengthOptions` is `{ edgeAbductions?, includeNodeSizes?, enforceMinimumGap?, penalizeDirection? }`. Go's nil `EdgeAbductions` is `undefined`, and it is not the same as an empty list: `undefined` means "the abductions of the graph's clusters" (`edgeLength` and `nodeEdgeLength`) or "none, and look at the container's children" (symmetry). Wherever Go builds an abduction slice that can stay nil, pass `undefined`, never `[]`, or that fallback is lost.
- **A scorer or a session is one object** (`NodeEdgeLengthScorer`, `EdgeLengthSession`): `score()`, `scoreUnlessAbove(offset, bound)`, `close()`; `edgeLength()`, `edgeLengthBase()`, `graphEdgeCrossings()`, `close()`. They return what the plain functions return (`scoreUnlessAbove` returns the full score, where Go may return a lower bound for a candidate it discards: do not rely on partial values), and are the place for an incremental implementation if #1480's measurement asks for one ([D776](../../v13/docs/decisions/D776.md)). Use them where Go does: a scorer for the candidate sweep of one node, a session for trial loops, so that a later speed-up reaches the caller without a change.
- **The graph's caches.** `edgeLength` reads and writes `graph.edgeLengthCache` (key: the 64-bit state hash as a `bigint`, `placementEdgeLengthState`). The turn, crossing and non-centre-port costs are derived from the geometry on first use (`graphTurnCost`, `graphCrossingCost`, `graphNonCenterPortCost` in `layoutgraph/graph-costs.ts`), as in Go, and stay until `resetPlacementCosts` or `resetTurnCost`. `snapshotPlacementCosts` and `restorePlacementCosts` roll a rejected candidate back.
- **Checked** against the oracle's objective values (`packages/conformance/src/tala/objectives.spec.ts`: every stage snapshot of the eight stage cases, every option set, every node) and by the Go unit tests, ported beside the code (`*.spec.ts`).

What is not ported, and why, is in [D776](../../v13/docs/decisions/D776.md): the context and polling, the pools, the goroutine fan-out, the sweep and early-exit modes and the incremental session, all of which run in Go only for a context that can be cancelled and return the plain path's values. Their Go tests (cancellation, pool bounds, worker panics) are not ported either.

#### What #1470 added to `layoutgraph`

Per the rule below, each in a file of its own; #1471 and later import these and do not port them again.

| File | Go source | Holds |
| --- | --- | --- |
| `node-geometry.ts` | `node.go`, `layout.go`, `hierarchy_access.go` | `center`, `area`, `orientation`, `overlapsAlongDimension`, `overlapsLine`, `passesThrough`, `distanceTo`, `distanceBetweenBoxes`, `isDescendantOf`, `containerLevel`, `nearestSharedAncestor`, `containerDirection`, `adjacent`, `effectiveContainer`, `isContainerNode`, `isTable`, `isClusterVessel` |
| `nodes-bounds.ts` | `node.go` | `modifierElementAdjustments`. #1478 removed `nodesBoundingBox` and `nodeBoundingBoxValues`, #1470's copy without the label parts: Go's `boundingBoxValues` and `Nodes.BoundingBox` are `labelledBoundingBoxValues` and `labelledNodesBoundingBox` of `node-fit.ts` (#1488), and their callers use those. |
| `edge-arrows.ts` | `edge.go`, `hierarchy_access.go` | `hasSourceArrow`, `hasTargetArrow`, `isDirected`, `directedEndpoints`, `isBetweenTableColumns`, `hasTableColumn`, `hasLargeArrowheadLabel` |
| `edge-table-ports.ts` | `edge.go` | `facingTablePorts`. The column port of a node (`tableColumnPortValue`), with Go's fallback to the side's n-th snap point for a node that is not a table, is in `node-ports.ts` (#1478). |
| `graph-costs.ts` | `graph.go`, `routing_access.go`, `placement_cost.go` | `graphTurnCost`, `graphCrossingCost`, `graphNonCenterPortCost`, `routingCosts`, `restoreRoutingCosts`, `halveTurnCost`, `resetTurnCost`, `isSequenceVessel`, the edge-length cache, `snapshotPlacementCosts`, `restorePlacementCosts` |
| `graph-cell-size.ts` | `graph.go` | `computeCellSize` |
| `segment-crossing.ts` | `segment_crossing.go` | `segmentsCross`, `countSegmentCrossings` |
| `geometry-policy.ts` | `geometry_policy.go`, `graph.go`, `node.go` | `CONNECTED_NODE_GAP`, `CROSSING_COST_WEIGHT` and the other constants scoring reads |

Outside `layoutgraph`: `geo/orientation-methods.ts` (`isDiagonal`, `isHorizontal`, `isVertical`, `getOpposite`), `geo/precision.ts` (`PRECISION`, `precisionCompare`, `truncateDecimals`) and `nodeshape/table.ts` (`tableColumnPortValue`).

### Label API

`labeling/` (#1478) is what `Preprocess` (#1471), `PlaceLabels` and `Normalize` (#1472) call. Import relatively from inside the package.

```ts
import { initialize } from './labeling/model.ts';            // Go's labeling.Initialize
import { place, placeNewEdges } from './labeling/placement.ts'; // labeling.Place, PlaceNewEdges
import { scoreEdgeLabelOverlaps } from './labeling/edge-search.ts'; // labeling.ScoreEdgeLabelOverlaps
import { positionArrowheadLabel } from './labeling/arrowhead.ts';   // labeling.PositionArrowheadLabel
import { SHARED_SEGMENT_CLEARANCE } from './labeling/placement.ts';
import { edgeLabelTopLeft, arrowheadLabelTopLeft, edgeBoundingBoxValues } from './layoutgraph/edge-labels.ts';
import { getPointOnRoute, mirrored, isOnEdge } from './label/edge-positions.ts';
```

- **`initialize(graph)`**, for `placement.Prepare` (#1471): fixes each authored node label and icon position (`positionFixed`) and gives each unset node label its shape's first preference, sequence members included.
- **`place(graph, workLimit?)`** is the `PlaceLabels` stage; **`placeNewEdges(graph, edges, workLimit?)`** places only `edges`' labels, every other label kept as an obstacle. Both run `validatePositionedGraphSelection` first and put every label position and percentage back if they throw. They take no context: Go's context only carries cancellation (D776). The work limit is Go's (`MAX_LABEL_PLACEMENT_WORK_UNITS`) and a run over it throws `WorkLimitError`.
- **An edge label's point**, for `Normalize` (#1472): Go's `Edge.LabelTopLeft` is `edgeLabelTopLeft(edge, position, width, height)`, `label.Position.GetPointOnRoute(route, strokeWidth, percentage, width, height)` is `getPointOnRoute(position, route, strokeWidth, percentage, width, height)`, which returns `{ point, index }` (`point` is `undefined` where Go returns nil, and the index is 0 for the offset positions, as Go's shadowed variable makes it). `arrowheadLabelTopLeft(edge, route, isTarget, label)` is `Edge.ArrowheadLabelTopLeft`.
- **A node label's point** is #1488's `labelTopLeft(node, position, width, height)` and `iconSize(node, position)` in `node-fit.ts`.
- **Other callers:** routing (#1475 to #1477) takes `positionArrowheadLabel`, `PositionedArrowheadLabel` and `placeNewEdges`; quality (#1479) takes `scoreEdgeLabelOverlaps` and `SHARED_SEGMENT_CLEARANCE`; and Go's `engine/compound_routes.go` calls `Place` a second time.
- **Shape policy:** `shapeLabelPositionPreferences(shape, tier)` of `nodeshape/label-policy.ts` gives a tier's positions as a `ReadonlySet` (Go's `LabelSet` bits do not fit JavaScript's 32-bit operators).

What `labeling/` added elsewhere, each in a file of its own:

| File | Go source | Holds |
| --- | --- | --- |
| `layoutgraph/edge-labels.ts` | `edge.go`, `labeling_access.go` | `EDGE_STROKE_WIDTH`, `edgeLabelTopLeft`, `arrowheadLabelTopLeft`, `isClusterEdge`, `edgeBoundingBoxValues` |
| `layoutgraph/labeling-access.ts` | `labeling_access.go`, `node.go`, `quality_api.go` | `labelBoxFits`, `nodeCovers`, `padLabelCandidate` (with Go's `pad`, whose only caller it is; only labeling calls it, so #1471 neither ports nor calls `pad`: the `Pad` stage is `placement.Pad`, a function of its own), `labelBoxesOverlap`, `labelOverlapArea`, `isImage` |
| `layoutgraph/node-ports.ts` | `node.go` | `nodePorts`, `nthPortValue`, `nthPortOnSideValue`, `nodeTableColumnPortValue` |
| `layoutgraph/positioned-validation.ts` | `positioned_validation.go` | `validatePositionedGraphSelection`, which runs the topology preflight first (#1479) |
| `label/edge-positions.ts` | d2 `lib/label/label.go` | `getPointOnRoute`, `mirrored`, `isOnEdge`, the edge positions |
| `geo/vector.ts`, `geo/segment.ts` | d2 `lib/geo` | `getUnitNormalVector`; the segment record |

Not ported: Go's cancellation and nil-context tests and checks (no context), and the topology-preflight test (#1479). Go's panic restore test is a throw from inside the search.

### Transaction API

The transaction layer (#1488) is what hierarchy (#1468), trees (#1469), placement (#1471) and packing (#1473) call. Import from `./layoutgraph/index.ts`. Every function is a Go method, with the receiver first, as the conventions below say.

```ts
import {
  newRequestTransaction, newRequestTransactionWithWorkGuard, contextWithTransactionWorkGuard,   // Go's NewRequestTransaction[WithWorkGuard]
  addOp, clearTransaction, commitTransaction, rollbackTransaction,
  updateTransactionState, cloneGeometryTransaction, preservePriorGraphState, releaseTransaction,
  captureTransactionPlacementCosts, restoreTransactionPlacementCosts, // CapturePlacementCosts, RestorePlacementCosts
  placementRejected, originalDimensions,
  newGraphStateSnapshot, updateGraphState, restoreGraphState,  // a rollback point without a transaction
  chargeTopologySnapshot, tracksNode, ownedNodes,
  isBadState,                                                  // IsBadStateWithWorkGuard
  INVALID_CANDIDATE, NON_IMPROVING_CANDIDATE, isCandidateRejection,
} from './layoutgraph/index.ts';
import type { Transaction, TransactionOp, TransactionOptions, GraphState } from './layoutgraph/index.ts';
```

- **Making one.** `newRequestTransaction(graph, ctx, options)` charges the run's transaction guard (`ctx.transactionWork`, Go's guard in the context); `newRequestTransactionWithWorkGuard(graph, ctx, guard, options)` charges `guard`. Options are Go's, in camelCase: `affectContainers`, `ignoreContainerEscape`, `affectEdgeRoutes`, `stableStructure` (Go replays memoised container wraps under it; the port recomputes them, with the same result while the caller keeps the promise: [D777](../../v13/docs/decisions/D777.md)).
- **A stage's own budget.** Go's trees and bin packing put their own guard in the context (`ContextWithTransactionWorkGuard`), and every transaction made with that context charges it. Here: `const stageCtx = contextWithTransactionWorkGuard(ctx, guard)`, then `newRequestTransaction(graph, stageCtx, options)`.
- **The root.** `chargeTopologySnapshot(graph, guard, node)` and `tracksNode(state, node)` take `Node | undefined`, as Go passes a nil container; the root is never tracked.
- **Operations return a rejection or nothing.** `addOp(t, () => …)`: an operation returns `INVALID_CANDIDATE` or `NON_IMPROVING_CANDIDATE` where Go's returns `ErrInvalidCandidate` or `ErrNonImprovingCandidate`, and throws any other error.
- **Commit.** `commitTransaction(t)` takes no context (there is no cancellation). It returns `undefined` (accepted), or a rejection after rolling the graph back; it rethrows any other error after rolling back. The rollback point stays where it was after an accepted commit: call `updateTransactionState(t)` to move it, as Go's callers do.
- **Placement costs** are not part of a rollback: `captureTransactionPlacementCosts(t, location)` and `restoreTransactionPlacementCosts(t)` keep and restore them, as Go's stages do. The snapshot itself is `snapshotPlacementCosts` and `restorePlacementCosts` of `graph-costs.ts` (#1470).
- **Topology snapshots** (`newGraphStateSnapshot({ captureTopology: true })`, then `updateGraphState(state, graph, guard)`, later `restoreGraphState(graph, state)`) are Go's `NewGraphStateSnapshot`, `UpdateWithWorkGuard` and `RestoreGraphState`.
- **Checked** by the Go unit tests of `transaction*_test.go`, ported beside the code, and by the charge and topology-rollback tests of `charge_snapshot_test.go` and `atomicity_p1_test.go`. `transaction-prefilter.spec.ts` runs Go's 3,000 random graphs and asserts the counts Go's run logs, so each of its 32,476 commits decided as Go's did.

#### What #1488 added to `layoutgraph`

| File | Go source | Holds |
| --- | --- | --- |
| `transaction.ts` | `transaction.go`, `tree_access.go`, `structure_api.go`, `placement_access.go` | the transaction, commit, rollback, update, clone, release, placement-cost capture |
| `transaction-state.ts` | `transaction.go`, `hierarchy_access.go`, `tree_access.go` | `GraphState` and its capture (`updateGraphState`), `chargeTopologySnapshot`, `tracksNode`, `ownedNodes` |
| `transaction-snapshot.ts` | `transaction_snapshot.go` | the topology snapshot and its restore, the route capture |
| `transaction-overlaps.ts` | `transaction.go` | the existing-overlap sweep, the post-state overlap check, the regression check |
| `transaction-marks.ts` | `transaction_marks.go` | the descendant walk, `containerBad`, `containerOverlapBad` |
| `transaction-prefilter.ts` | `transaction_prefilter.go` | `placementRejected` |
| `snapshot-slots.ts`, `existing-overlaps.ts`, `work-batch.ts`, `errors.ts` | the Go files of the same names | the slots, the overlap set, `BatchedSteps`, the candidate rejections |
| `graph-validation.ts` | `graph.go`, `packing_access.go` | `structurallyBad`, `hasBadOverlapState`, `doesOverlapWithDimensions`, `isBadState`, `FixedOriginCache`, `containerFixedOrigin`, `isPointPastFixedOrigin`, `addNode` |
| `graph-walk.ts` | `graph.go`, `node.go` | `appendDescendantNodesGuarded`, `forEachDescendant`, `appendAncestorsGuarded`, `rdfsWalk` |
| `node-overlap.ts` | `node.go`, `hierarchy_access.go`, `placement_access.go` | `deltaToCounted`, `deltaTo`, `orientationAtPoint`, `doesOverlap`, `doesOverlapExact`, `surrounds`, `translate`, `moveNodeWithChildren`, `moveNodeAbsWithChildren` |
| `node-fit.ts` | `node.go`, `graph.go`, `quality_api.go` | `wrapChildren`, `positionContainerChildren`, `containerPadding`, `fittedDimensions`, `fixedBounds`, `labelledBoundingBoxValues` (Go's `boundingBoxValues` with the outside label and icon parts), `labelledNodesBoundingBox`, `nodesFixedOrigin`, `nodeFixedOrigin`, `expandForLabels`, `fitToBoundingBox`, `needsAutomaticCaptionRoom`, `insidePlacement`, `innerBox`, `labelTopLeft`, `iconSize`, `outsideIconReserve`, `hasIconDecoration`. Go's `unroundedFixedBounds`, `fitNodeToGraph`, `CanContain` and `UpdateSpacing` are #1471's, in `node-fit-placement.ts` and `node-spacing.ts`. Go's `pad` is #1478's (`padLabelCandidate`, `labeling-access.ts`): only labeling calls it, and #1471's `Pad` stage is `placement.Pad`, which does not |
| `cluster-geometry.ts`, `sequence-geometry.ts` | `cluster.go`, `group_geometry.go`, `sequence.go` | `syncClusters`, `syncClusterGeometry`, `resizeCluster`, `arrangeClusterNodes`, `syncSequences`, `syncSequenceGeometry`, `sequenceAdvance` |
| `geometry-gaps.ts` | `geometry_policy.go` | `NODE_GAP`, `TABLE_NODE_GAP`, `CONTAINER_PADDING`, `MAX_ICON_SIZE` (the rest is #1470's `geometry-policy.ts`) |

### Node placement API

`placement/` (#1471) is what the refinement stages (#1472) build on. Import relatively from the file named after the Go file. The entry points:

```ts
import { placementPrescale, placementPrepare, placementPlace, normalizeGaps, placementPad } from './placement/stages.ts';
import { placeNodes, placeChildrenOrder } from './placement/node-placement.ts';
import { placeNodesOrthogonally } from './placement/node-placement-orthogonal.ts';
import { direct, mirrorAxes } from './placement/direct.ts';                       // Go's direct, mirrorAxes
import { placementTranspose, rotateAround } from './placement/transpose.ts';      // Go's transpose
import { optimizeCluster, optimizeClusterWithRollback, alignConnectedNodes, alignVessel } from './placement/cluster-optimization.ts';
import { orientationContext, orientSourceInterior } from './placement/container-orientation.ts';
import { compaction } from './placement/compaction.ts';
import { CompactionSchedule } from './placement/compaction-schedule.ts';
import { placementGapNormalization, reduceGapToNeighbors } from './placement/gapreduction.ts';
import { GapNoopReplay } from './placement/gap-noop-replay.ts';
import { moveNodeToBest } from './placement/moves.ts';
import { median, medianToNeighbors, adjacents, occupied } from './placement/metrics.ts';
import { newSizelessOptimizer } from './placement/sizeless-optimizer.ts';
import { newSizedOptimizer } from './placement/sized-optimizer.ts';
import { HORIZONTAL_AXIS, VERTICAL_AXIS, FORWARD_DIRECTION, BACKWARD_DIRECTION } from './placement/axis.ts';
import type { LayoutAxis, TraversalDirection } from './placement/axis.ts';
import { PLACEMENT_PADDING, COMPACTION_FACTOR, LARGE_GAP_THRESHOLD } from './placement/tuning.ts';
import { snapshotNodePositionsContext, restoreNodePositions, roundToPreviousCellSize } from './placement/types.ts';
```

- **Names.** Go's names in camelCase. Where one would clash with another export of the package it takes the Go package's name: `placementPlace`, `placementPrescale`, `placementPrepare`, `placementPad`, `placementTranspose` (the engine exports the stage `transpose`), `placementGapNormalization`, `treesPlace` (`trees.Place`). `trees.Descendants` is `descendants` (`trees/traversal.ts`).
- **The rest of `placement/`** is the refinement's (#1472): see [Placement refinement API](#placement-refinement-api).
- **Rejections.** `optimizeCluster` returns `{ changed, rejection }`; a transaction's rejection stays a value (`INVALID_CANDIDATE`, `NON_IMPROVING_CANDIDATE`) as in the Transaction API.
- **Context values** that Go keeps in its `context.Context` are optional `RunContext` fields: `scoreMemoStats` (Go's `scoreMemoContextKey`), `containerOrientationDisabled`, `orientationTrial`, and the test switches `skipIdlePasses` and `skipKnownNoOpCompactions` (Go's package variables; unset is Go's default, `true`).
- **One path.** The optimizers run the stepped path only: the counted unoccupied search and the counted candidate fill are not ported. Go documents each as giving the stepped path's result and work. The score memo never answers a score: Go uses it, on the stepped path too, only when the context can be cancelled, and the port's `usable()` always says no, as Go's does under `context.Background()`; results and charges are the same. See [D779](../../v13/docs/decisions/D779.md).
- **The graph preflight** (`layoutgraph.Validate`, `validateEngineGraph`, `ValidateSubgraphCombination`) runs where Go runs it since #1479 (`layoutgraph/topology-preflight.ts`).
- **Checked** by the stage snapshots (`stages.spec.ts`: the five stages on all eight cases), by the Go unit tests, ported beside the code, and, for the cluster optimization that no stage case reaches past its first test, by five oracle cases (`placement/cluster-optimization.spec.ts` against `placement/cluster-flips.json`).

#### What #1471 added to `layoutgraph`

| File | Go source | Holds |
| --- | --- | --- |
| `subgraph-split.ts` | `graph.go`, `subgraph_access.go` | `splitSubgraphs`, `splitSubgraphsTracked`, `splitSubgraphsWithOwnership`, the ownership journal |
| `layout-abductions.ts` | `layout.go`, `graph.go` | `abductEdges`, `restoreEdgeAbductions`, `applyEdgeAbductions`, `graphAddEdge` |
| `graph-placement.ts` | `graph.go`, `hierarchy_access.go`, `packing_access.go`, `placement_access.go`, `structure_api.go`, `existing_overlaps.go` | `wouldOverlapWithWorkGuard`, `syncNestedGeometry`, `allDescendantNodes`, `allDescendantNodesWithWorkGuard`, `isTreeSentinel`, `copyEntitiesFrom`, the graph bounds and area, `containerRdfsOrderUnbounded` |
| `node-placement-access.ts` | `node.go`, `edge.go`, `label.go`, `icon.go`, `tree.go`, `cluster.go`, `sequence.go`, `placement_access.go`, `tree_access.go` | `deltaToGuarded`, `doesOverlapAt`, `isAdjacentTo`, `isMajorityTarget`, the arrowhead predicates, the label and icon position flags, the debug ids |
| `node-fit-placement.ts` | `node.go`, `graph.go`, `hierarchy_access.go`, `placement_access.go` | `fitToGraph`, `canContain`, `unroundedFixedBounds`, the node-set bounds and centre, `setGraphReference`, `numAdjacent`, the fixed-node lists |
| `node-spacing.ts` | `node.go`, `layout.go` | `updateSpacing`, `computeNodeSpacing` |
| `node-reachability.ts`, `connected-set.ts` | `node.go`, `connected_set.go` | `reachableNodesContext`, `allReachableNodesContext`, `connectedNodes`, `connectedNodeSet` |
| `nodes-clusters.ts`, `nodes-nears.ts`, `herding.ts` | `node.go`, `hierarchy_access.go`, `herding.go`, `structure_api.go` | `nodesDistanceClustersWithWorkGuard`, `detachPlacementNears`, the herd assignment and its pair counts |
| `geometry-image.ts`, `node-graph-ownership.ts`, `structure-limits.ts` | the Go files of the same names, `geometry_policy.go` | `GeometryImage`, the ownership snapshot, `MAX_TOPOLOGY_REFERENCES`, `MIN_ARROWHEAD_CLEARANCE` |

Outside `layoutgraph`: `geo/point-median.ts` (`getMedian`, `getOrientation`), `geo/orientation-string.ts`, `limits/optimization.ts`.

### Placement refinement API

The refinement stages (#1472) run after `NodePlacement`, and `Dejitter` and `Normalize` after routing. Each stage file of `engine/stages/` calls one function. Import relatively from the file named after the Go file.

```ts
import { placementSwap, transposeAll, placementAlign, placementNormalize, reservePortLengths } from './placement/stages.ts';
import { placementOptimizeClusters } from './placement/cluster-optimization.ts'; // Go's OptimizeClusters
import { placementBalanceSymmetry, isSimple } from './placement/symmetry.ts';
import { placementEquidistance } from './placement/equidistance.ts';
import { placementDejitter } from './placement/dejitter.ts';
import { placementAlignAxes, alignmentDeltas } from './placement/alignment.ts';  // Go's alignAxes
import { swapOptimize, nearestSwapCandidates, swapPositions, smartSwapPositions } from './placement/swap.ts';
import { withinMaxSize, intersectsOtherNode } from './placement/metrics.ts';
import { JITTER_THRESHOLD, SIGN_FLIP_PADDING } from './placement/tuning.ts';
```

- **Names.** Go's `Align`, `Swap`, `Normalize`, `BalanceSymmetry`, `Equidistance`, `Dejitter`, `OptimizeClusters` and `alignAxes` share a name with a stage of `engine/` or another export, so they take the `placement` prefix, as the node placement API's do.
- **Results.** `placementOptimizeClusters` and `placementEquidistance` return whether anything changed (the stage keeps it in `alignAxesNeeded`), and `placementDejitter` whether a route changed (the stage keeps it in `forceReroute`). A commit that Go expects to pass and returns as the stage's error when it is rejected throws an `Error` with the rejection as its message.
- **Atomic.** Each stage puts the graph back when it throws, as Go's do on an error or a panic: `OptimizeClusters` its rollback record, `BalanceSymmetry` and `Dejitter` the first transaction's rollback point (with the routes for `Dejitter`), `Equidistance` the node positions.
- **Go's map order** ([D780](../../v13/docs/decisions/D780.md)). `BalanceSymmetry` collects a node's neighbours in a Go map and reads them back unsorted, so with three or more neighbours Go's own result is random from run to run. The port reads them in insertion order, which is always one of the orders Go can take. In all 64 TALA inputs every node that passes the stage's checks has two neighbours, which is why the goldens are stable. `alignAxes` joins the sequences' abductions in map order too (`alignment.ts`, `newAlignRun`); there the order cannot change the result.
- **The graph preflight** that `Equidistance` runs first (`layoutgraph.Validate`) is in since #1479, as for node placement.
- **Checked** by the stage snapshots (all eight stages on all eight cases; each changes something in at least one) and by the Go unit tests of `dejitter_test.go`, `dejitter_atomicity_test.go`, `swap_neighbourhood_test.go`, `centered_neighbors_test.go`, `symmetry_resource_test.go`, `cluster_optimization_test.go`, `cluster_optimization_atomicity_test.go` and the equidistance test of `atomicity_test.go`, ported beside the code. Go's cancellation tests interrupt from a context's `Err`; the port has no cancellation, so where a test checks a rollback it throws from a probe at the same moment, and the rest are not ported.
- **More oracle evidence** (review of #1498): four TALA inputs that decide branches the stage cases do not (`generated/refinement/<case>.json`, checked by `packages/conformance/src/tala/refinement-cases.spec.ts`): `benchmark/18tables` at `AlignAxes` 10 and `Dejitter` 23 (the table deltas and tie rule of `alignAxes`, `Dejitter`'s sign flip along the move), `ovg/cluster_edge_balance` at 13 to 17, `layout/dense` at 15 and 16, `regression/container_escape_6` at 23 (`Dejitter`'s node intersection). And Go's results on built graphs for what no TALA input decides (`generated/placement/refinement-built.json`, from `tools/tala-oracle/built/refinement.json`, checked by `placement/refinement-built.spec.ts`): each refusal of `Dejitter`, the diagonal edge, the ties of `chooseSwap`, `tryMove` and `moveToCentre`, and more, each with the branch it decides. Three branches are still decided by no Go result: the final table check of `alignAxes`, whether its second slide keeps its length, and the `floor` of the label point in `Normalize`.
- **Not ported**: `TestOptimizationHelpersCanceledBeforeWork` (`cancellation_test.go`, which calls `tryMove`), cancellation only.

#### What #1472 added outside `placement/`

| File | Go source | Holds |
| --- | --- | --- |
| `layoutgraph/refinement-access.ts` | `edge.go`, `node.go`, `sequence.go`, `layout.go`, `placement_access.go` | `numSegments`, `isAxisAligned`, `hasLeakyEdge` (with `dfsWalk`, added to `graph-walk.ts` beside `rdfsWalk`), `orthogonalDistanceTo`, `spillsOutOf`, `abductedNodeByEdge`, `clusterRdfsOrder` |
| `geo/orientation-sides.ts` | d2 `lib/geo/orientation.go` | `sameSide` |

### Dependency direction

`src/package-boundaries.spec.ts` is the port of TALA's `TestInternalPackageDependencies`. It holds one table: for each folder, the folders it may import, which are the ones its Go package imports. A folder without a row fails the spec, so a new folder is a deliberate change to the table.

- `go-rand/`, `go-math/`, `go-sort/` and `go-runtime/` are Go's runtime. Every folder may import them, and they import nothing but each other.
- Only `adapter/` and the entry files (`index.ts`, `plugin.ts`) import `@mermaid-js/core`. The engine works on TALA's records only.
- Nothing below `engine/` imports `engine/` or `adapter/`.

## How a render runs

```
LayoutGraph -> adapter/in.ts -> TALA graph -> layoutgraph/clone.ts, once for each seed
                                              -> engine/layout.ts -> engine/pipeline.ts (37 stages)
                                           -> adapter/select.ts keeps the best result
                                              and gives it its trials, each on a clone
            <- adapter/out.ts <- the graph that was selected
```

- **One pass in** (`adapter/in.ts`). String ids end here: node `i` is `i + 1`, group `j` is `nodes.length + j + 1`, edge `k` is `k + 1`. Sizes are rounded up to whole numbers, as TALA's are. A group is a container whose label is its title. An edge with its arrow at the source only is turned round (`ReversedForLayout`), as D2's adapter does.
- **One clone for each seed** (`layoutgraph/clone.ts`), a direct copy, and one for each trial of the selected seed. Nothing on this path serializes: `adapter/adapter.spec.ts` fails on a `JSON.stringify`, `JSON.parse` or `structuredClone`.
- **One pass out** (`adapter/out.ts`). It reads the dense ids back through the same arrays. A group's title, an edge's label and its end labels are where TALA placed them (`labelTopLeft`, `edgeLabelTopLeft`, `arrowheadLabelTopLeft`, see [Label API](#label-api)), given as the centre of TALA's box.
- **Every stage runs.** `engine/layout.ts` runs TALA's 37 stages on the clone (`runAllStages`). No stage passes through: `PipelineStage.run` is a function, not an optional one. The stand-in placement of the walking skeleton (`engine/skeleton.ts`) and the `LIVE_PIPELINE` switch of D782 are gone.

### Seeds and selection

`adapter/select.ts` is the part of TALA's `Layout` (`layout.go`) from the seed plan to the result it applies, as far as it works on TALA's own records (D786):

| Step | Go | Port |
| --- | --- | --- |
| Each seed | `runLocalSeed`: `engine.Layout` on a clone, under an orientation trial that turns nothing and records what could turn; then `evaluateSeedResult` | `runLocalSeed`, `layoutAttempt`, `evaluateSeedResult` (`seed-result.ts`) |
| The check of a result | `validateCompletedGraph`, `validateLayoutResultTopology`, `validateLayoutResultMetadata` (`result_validate.go`), then `quality.EvaluateWithArea` | `result-validate.ts`, `quality/scoring.ts` |
| The choice | `coordinateLocalSeeds` with `layoutScore.compare`: the lowest penalty, then the smallest area, and on an exact tie the later seed in the list | `coordinateSeeds` (`seeds.ts`), `compareScores` (`quality/score.ts`) |
| Placement axes | `considerPlacementAxes`: at most one more run of the selected seed, which may give crowded ports room, turn a source container sideways in a horizontal flow, or follow each distinct direction once | `placement-axes.ts`, `direction-agreement.ts` |
| Compound | `engine.CompoundCandidate` (one rigid-container placement, its stream seeded with 0, then a reroute), kept when it scores better; then `engine.PreserveCompoundRoutes` | `engine/compound-candidate.ts`, `engine/compound-routes.ts` |
| Compact spacing | `considerCompactHierarchy`, only when the compound candidate was not taken | `compact-hierarchy.ts` |
| Loop clearance | `considerLoopClearance`, behind the size rule of `supportsRouteRefinements` (1 to 256 edges, at most 256 nodes) | `loop-clearance.ts` |
| Branch order | `orderEquivalentBranchSlots`, on every result | `branch-slots.ts` |
| Route refinements | `refineSelectedRoutes`, behind the same size rule | `selected-routes.ts` |

After those steps, two more of `Layout` run on the selected result (#1480, D785): `orderEquivalentBranchSlots` (`branch-slots.ts`) puts a hierarchy's interchangeable branches back in declared order, and `refineSelectedRoutes` (`selected-routes.ts`, with the `selected_routes.go` family in `routing/`) refines the routes, behind the same size rule as the loop clearance. The whole-layout adjustments from `tightenPinnedNear` to `considerCenteredBranches` are not ported: they read D2's records and D2's exporter, and no Mermaid graph reaches them. D785 has the file-by-file reasons. Every Mermaid golden (`packages/conformance/src/tala/generated/mermaid/`, D785) is the graph D2's `Layout` applies, byte for byte.

- **A failed seed is left out.** What Go's `runLocalSeed` takes as a failed attempt ends one attempt and not the layout (`isAttemptFailure`): the errors Go's code returns (a work limit, a broken invariant, a result that does not validate, a score that cannot be read) and `GoPanic` (`go-runtime/panic.ts`), which the port throws where Go panics. When every seed fails, the first failure is thrown and the plugin falls back to `layered` with a warning. A `TypeError`, `RangeError` or `ReferenceError` is a mistake in the port: it stops the layout at once, and the plugin draws with `layered` and warns `TALA_FAILED`, so that it is seen and not hidden as a failed seed. **No failure of TALA fails a render** (D786).
- **A trial never spoils the result.** A trial that fails, or that does not improve what it must, leaves the selected result as it was (`refineSeedResult`, `considerSeedCandidate`).
- **Each attempt has its own transaction budget** (`newRunContext`), as in Go, where the root package's context has no guard and `engine.Layout` makes one.
- **The topology preflight** (`layoutgraph/topology-preflight.ts`, Go's `validateEngineGraph`) runs where Go runs it: in `clone`, in `validatePositionedGraphSelection`, and first in every stage function that calls `layoutgraph.Validate` in Go (grouping, hubs, trees, hierarchy, placement's initialization, compaction and equidistance, packing's combine, routing's stages). It changes nothing on a valid graph. Go keeps lookup hints on the records and pooled scratch between calls; the port has neither (no module state, and the records have no hint fields), so each call builds its inventory anew.

## Porting a stage

1. Port the Go package into its folder. Each file starts with a comment naming the TALA file it comes from.
2. Put the stage's function in `src/engine/stages/<stage>.ts`. That file's header names the Go method, what it calls and the ticket. Change nothing else in `engine/`: `stages.ts` imports every stage file and is the same for every ticket, so two tickets never edit one list. (The one exception: #1468 moves `HierarchyPlacement` and `HierarchyDiscovery` out of `engine/pipeline.ts`.)
3. Run `pnpm vitest run --maxWorkers=4 packages/conformance/src/tala`. `stages.spec.ts` picks the stage up by itself: it runs it alone on each snapshot case (the oracle's state before the stage in, the oracle's state after it compared), and chained from the input with the ported stages before it. See [the conformance README](../conformance/src/tala/README.md#the-stage-harness).
4. If the stage reads state that graph JSON does not hold and an earlier stage sets, add `packages/conformance/src/tala/harness/preludes/<stage>.ts` naming that stage. See [the same README](../conformance/src/tala/README.md#hidden-state-and-preludes), also for what to do when that stage is not merged yet.
5. If your folder is new, add its row to `src/package-boundaries.spec.ts`.

`AlignAxes`, `BinPack` and `EdgeRouting` run more than once. Each has one file.

"Switched on in the pipeline frame", in a stage ticket's acceptance criteria, meant steps 2 and 3: registered in the stage file and checked by the harness (D775). Since #1479 every stage also runs in a render.

### Who ports what

| Stage | Ticket |
| --- | --- |
| `PreprocessSequences`, `PreprocessClusters`, `PreprocessHubs`, `CleanupStuff` | #1467 (done) |
| `PreprocessHierarchies` | #1468 (done) |
| `PreprocessTrees` | #1469 (done) |
| `Prescale`, `Preprocess`, `NodePlacement`, `GapNormalization`, `Rescale` | #1471 |
| `SwapStuff`, `Transpose`, `AlignAxes`, `OptimizeClusters`, `BalanceSymmetry`, `Equidistance`, `Dejitter`, `Normalize` | #1472 |
| `BinPack` | #1473 (done) |
| `EdgeRouting` | #1476 |
| `Crosshatch`, `SimplifyEdgeRoutes`, `SwapEdgePorts`, `StraightEdgesFallback`, `BalanceEdgeSegments`, `FixClusterEdgeBranching`, `TraceEdgesToShapeBorder`, `ReorderDuplicates`, `NudgeEdgeChannels`, `ShortcutEdgeRoutes` | #1477 (done) |
| `PlaceLabels` | #1478 |

`Preprocess` (`placement.Prepare`) calls `loops.ComputeOffsets` and `labeling.Initialize`. `initialize` is #1478's (`labeling/model.ts`); #1471 imports it and ports what of `loops` it calls (`loops/loops.ts`), to which #1476 adds.

### Shared code in `layoutgraph`

Most stage tickets need more of `layoutgraph` than is here. So that two tickets do not write the same file:

- **The topology preflight is #1479's**: `topology-preflight*.ts`. A stage calls `validate(operation, graph)` where Go calls `layoutgraph.Validate`.
- **The records and the clone are the skeleton's** (#1466): `graph.ts`, `node.ts`, `edge.ts`, `cluster.ts`, `sequence.ts`, `tree.ts`, `hierarchy.ts`, `label.ts`, `edge-style.ts`, `id.ts`, `clone.ts`, `bounds.ts`, `run-context.ts`, `work.ts`. A ticket adds a field to a record where Go has it, and changes nothing else in these files.
- **The transaction layer is #1488's**: `transaction.go`, `transaction_snapshot.go`, `transaction_marks.go`, `transaction_prefilter.go` and what they need, listed [above](#what-1488-added-to-layoutgraph). It took the container fit (`node-fit.ts`) and the cluster and sequence syncs from #1471 and #1467, which use those files (D777).
- **Anything else a stage ticket needs from `layoutgraph`, it ports in a file of its own**, named after the Go file and its own domain where the Go file is shared: the methods of `node.go` that #1469 needs go in `layoutgraph/node-trees.ts`, not in `node.ts`. It does not edit a file another open ticket made. If the function it needs is already in another ticket's open PR, it waits for that PR or agrees with the coordinator who ports it; it never ports it a second time.
- `layoutgraph/index.ts` and `layoutgraph/run-context.ts` are shared and additive: a ticket adds its exports, or the field for a `context.WithValue` it ports, and touches no other line.
- `layoutgraph/bounds.ts` is Go's `Graph.bounds` (#1478): the nodes' `fixedBounds` of `node-fit.ts`, which has the outside labels, icons and fixed origin, and each edge's `edgeBoundingBoxValues`, label and arrowhead labels included.

## Discovery

`grouping/` and `proximity/hubs.ts` (#1467, with what #1471 ported of them for placement) are TALA's discovery stages.

| TS file | Go file | Holds |
| --- | --- | --- |
| `sequences.ts` | `sequences.go` | `addSequences` (`PreprocessSequences`): the remembered sequences that still hold, then each container's new runs, each replaced by a vessel; `buildSequence`, `addSequence`, `abductSequenceEdges`, `nextAvailableNodeId` |
| `sequence-edges.ts` | `sequences.go` | `sequenceDefiningEdges`, for the result validation of #1479 |
| `step-paths.ts`, `step-geometry.ts` | `step_paths.go`, `sequences.go` | the step network and its paths (`identifySequences`); the geometry a fused row needs (`compatibleStepGeometry`: one height, matching wedges, captions no later opaque step covers), `sequenceStepWidth` |
| `add-clusters.ts` | `clusters.go` | `addClusters` (`PreprocessClusters`): each container's siblings of one shape and like size, neighbours and edges, in a row or a column, with a stream of their own per container |
| `clusters.ts`, `cluster-discovery.ts` | `clusters.go`, `cluster_discovery.go` | `assignArrangement`, `paddingBetween`, `createVessel`, `addCluster`, `abductClusterEdges`; the discovery index (neighbours, edge signatures, size estimates) |
| `lifecycle.ts` | `lifecycle.go` | `resetClusters`; `cleanup` (`CleanupStuff`) |
| `../proximity/hubs.ts` | `proximity/hubs.go` | `addHubs` (`PreprocessHubs`) |

- **Shape kinds.** Go's `SameShape` and `IsSequenceStep` compare shape kinds, not type names: the empty type and `Square` are one shape (`layoutgraph/node-sequences.ts`). No TALA input tells the two apart; the random differential does. For #1480: TALA's root package does the opposite in `pinned_near.go`, `pinned_frame.go` and `frame_clearance.go`, where `GetType() == SQUARE_TYPE` is false for the empty type.
- **Rollback.** `addSequences` and `addClusters` take a topology snapshot first and put the graph back when they throw, as Go does on an error or a panic. `addHubs` sets the graph's hubs only once its scan is done.
- **Preflight.** Go's `layoutgraph.Validate` runs before each stage since #1479, as for the other stages.
- **Evidence.** The stage snapshots of the eight stage cases; all 53 distinctly named TALA inputs run as stage cases (each stage alone, and chained from the input); seven of them that reach code the eight do not, kept as `generated/grouping/<case>.json` (`grouping-cases.spec.ts`); 3,000 random graphs against Go (`engine/discovery-differential.spec.ts`, from `tools/tala-oracle/overlay/grouping_differential_test.go.txt`, built on the generator of the review of #1502): step rows up to seven long, groups of up to eight siblings round shared hubs, containers nested three deep, nears and nears on the vessels at `Cleanup`, `ResetClusters` on live clusters, changes before a second `AddSequences`, and long, multi-line and non-ASCII captions, each case through every discovery stage twice; and the Go unit tests, ported beside the code. Go's tests of nil clusters, nil keys and `ResetClusters`' three filter paths are not ported (the port has neither); the rest of `TestResetClustersPreservesLegacyEdgeCases` is, in `lifecycle.spec.ts`; its cancellation and panic probes are probes on the graph or work limits (see each spec's header). `TestClustersDFSOrder` tests `ClusterRDFSOrder` (#1472's `refinement-access.ts`) and is in `clusters.spec.ts`.

What #1467 added elsewhere:

| File | Go source | Holds |
| --- | --- | --- |
| `layoutgraph/node-sequences.ts` | `structure_api.go`, `node.go`, `sequence.go`, `graph.go` | `isSequenceStep`, `sameShape`, `connectionTo`, `removeNode`, `disconnect`, `placeSequenceVessel`, `plainCaptionSpacing`, `stepDecorationSide`, `stepDecorations` |
| `labelgeom/icon.ts` | `labelgeom/icon.go`, d2's `d2target` | `iconSize` |

## Packing

`packing/` is TALA's `internal/packing`. The `BinPack` stage (`engine/stages/bin-pack.ts`) calls `pack(ctx, graph, undefined)`; `CombineSubgraphs` (#1471) is the folder's other entry point.

| TS file | Go file | Holds |
| --- | --- | --- |
| `binpack.ts` | `binpack.go` | `pack` (Go's `Pack`), `packAtomic`, `packGuarded` and its set-up: the move out of the way, the first subgraph, the packed segments, the sides a routed container may move; `packWithWorkLimit` of `binpack_test_helpers_test.go` |
| `binpack-discovery.ts` | `binpack.go` | the three kinds of subgraph of a level: pinned nodes and what they reach, subgraphs with a tie to another container, contained ones |
| `binpack-place.ts` | `binpack.go` | the greedy loop: candidates (`placementCandidatesGuarded`), `evaluate`, the choice and its commit |
| `binpack-finish.ts` | `binpack.go` | the end of a level: the score test, the container fit, the restore |
| `binpack-segments.ts` | `binpack.go` | `estimateRouteSegments`, `estimateEdgeSegments`, `routedEdgeSegments`, `blocksRoutesWithDeltasGuarded`, `packedLeavesBlockFixedRoutes` |
| `binpack-state.ts`, `binpack-constants.ts` | `binpack.go` | `packGuarded`'s locals as one record, Go's point-keyed maps; `subgraphPadding`, `subgraphSquareDampener` |
| `score.ts` | `score.go` | the packing score and frame, the decoration counts |
| `candidate-order.ts` | `candidate_order.go` | the score-ordered candidate check |
| `guard.ts`, `guard-sync.ts`, `guard-routes.ts` | `guard.go` | the guarded helpers; the geometry syncs on the stage's guard; `allEdgesHaveCompleteRoutesGuarded` |
| `routed-container.ts`, `routed-container-geometry.ts` | `routed_container.go` | whether a routed container may take its smaller box |
| `parse-float.ts` | Go's `strconv/atof.go` | `strconv.ParseFloat`, for an edge's corner radius |
| `bounds.ts` | `bounds.go` | Go's value copies of graphbounds' bounds, which are graphbounds' functions here |

- **The stage's own budget.** `pack` makes Go's `BinPack` guard (`MAX_BIN_PACK_WORK_UNITS`) and gives it to every transaction through `contextWithTransactionWorkGuard`, as Go's `packAtomic` swaps the context's guard. A throw anywhere puts back every node and route (`restoreGraphState` of the snapshot taken first).
- **Pins.** Pinned nodes (`fixedTopLeft`) and what they reach never move; the other subgraphs are packed round them, and a pinned subgraph's fixed origin (its top left minus its pin) is its top left in the bounds (`fixedBoundingBox`). No TALA input pins a node, so the evidence is two random differentials against Go. The ordering graphs (`ordering-graphs.spec.ts`, 1,500) pin a node in 592, always where the node already is, so their fixed origin is (0, 0); they have no nested container, no pinned container, no near and no node of degree above two, and none ends in an error. The pin graphs (`packages/conformance/src/tala/packing-pins.spec.ts`, 103, from the review of #1503) reach the rest: pins at negative coordinates, at an offset origin (47 graphs with a fixed origin other than (0, 0)) and outside their container's box, pins moved onto each other, pinned containers, containers nested three deep with pins in them, nears, hierarchies, nodes of degree above two (82 graphs), routes with corner radius texts, a container as root, and 28 error results (broken routes and work limits).
- **Test switch.** Go's package variable `candidateOrderingDisabled` is `PackOptions.candidateOrderingDisabled` (no module state).
- **Checked** by the stage snapshots (`stages.spec.ts`, both places on all eight cases); by seven more TALA inputs that reach branches those miss (`packing-cases.spec.ts`, `generated/packing/`); by Go's results on two sets of random graphs: the 1,500 graphs of Go's `TestPackCandidateOrderingMatchesPlainLoop` (`ordering-graphs.spec.ts`, built from Go's `math/rand` on both sides and compared by work units, error and a hash of the geometry with what `tools/tala-oracle/overlay/packing_ordering_test.go.txt` printed) and the 103 pin graphs (`packing-pins.spec.ts`, read as graph JSON on both sides and compared by result, work units and every node's box and route with what `packing_pins_test.go.txt` wrote), errors included: after a failed commit the port charges Go's `checkCanceled` unit, and a failure inside `shouldVisit` lets the walk end as Go's does; and by the Go unit tests of `correctness_test.go`, `routed_container_test.go`, `candidate_order_test.go`, `guard_test.go` and `atomicity_test.go`, ported beside the code. Go's probes cancel through the context; the port's throw from a probe guard at the same places.
- **Not ported**: `TestPackValueBoundsMatchGraphbounds` (`bounds_test.go`) compares packing's bounds with graphbounds', which are one function here; `TestBinPackCanceled` and `TestBlocksRoutesMidLoopCancellation`, cancellation only (`TestCombineSubgraphsMidLoopCancellationRestoresExactGeometry` is ported with a probe on the `CombineSubgraphs` guard); `TestCombineSubgraphsValidatesNodeOwnedTopologyAcrossSharedNilMaps`, which needs the preflight (#1479). Go's nil edge and nil route point cannot be built here: the transaction snapshot reads every edge first, so those tests check packing's inventory check directly.

What #1473 changed outside `packing/`: `needsCenteredLabelWidth` of `layoutgraph/node-fit.ts` is exported.

## Hierarchy

`hierarchy/` (#1468) is TALA's `internal/hierarchy`. The `PreprocessHierarchies` stage runs `assignHierarchies` on `candidates(graph)`, then `placeHierarchies`, then `removeIsolatedMemberships`.

| TS file | Go file | Holds |
| --- | --- | --- |
| `eligibility.ts` | `eligibility.go` | `candidates`: the nodes that may join a hierarchy |
| `discovery.ts`, `discovery-checks.ts` | `discovery.go` | `HierarchyDiscovery`, `assign`, `assignHierarchies`, `build`, `removeIsolatedMemberships`; `isValid`, `is1N1`, `countEdgeDirection`, `minimumWorkflowExtentFits` |
| `discovery-dag.ts`, `discovery-cycles.ts` | `discovery.go` | `makeSimpleDAG` and its steps; the feedback edges (Kosaraju, then Eades' heuristic) |
| `rank.ts`, `rank-problem.ts`, `rank-graph.ts`, `rank-simplex.ts`, `rank-simplex-tree.ts`, `rank-queue.ts` | `rank.go`, `rank_graph.go`, `rank_simplex.go`, `rank_queue.go` | `rankDAG`: network simplex with Bland's rule and its optimality certificate. It draws nothing from a random stream |
| `placement.ts` | `placement.go` | `HierarchyPlacement`, `place`, `placeHierarchies` |
| `scope.ts` | `discovery.go`, `placement.go` | the container scope `assign` and `place` share: the children's graph, its split, the deferred restore |
| `placement-node.ts`, `placement-levels.ts`, `placement-geometry.ts` | `placement.go` | the placement nodes, the dummy chains, the rows and their spacing, transpose and mirror |
| `crossing.ts`, `sifting.ts` | `crossing.go`, `sifting.go` | crossing reduction and global sifting |
| `brandes-kopf.ts`, `brandes-kopf-nodes.ts`, `brandes-kopf-compaction.ts` | `brandes_kopf.go` | the four alignment sweeps and their balance |
| `loop-clearance.ts` | `loop_clearance.go` | `clearLoopRanks` |
| `compound.ts`, `compound-order.ts` | `compound.go` | `placeCompound`, for the engine's `CompoundCandidate` (#1479) |
| `orientation.ts` | `orientation.go` | `isHorizontalHierarchy` (#1474) |

- **Two random streams.** Ranking draws nothing. Placement draws from `HierarchyPlacement.random`, the pipeline's second stream (Go's `hierarchy.Placement.Random`), in `createPlacementNodes`'s shuffles; the stage snapshots record it as `hierarchyRandomDraws`. `HierarchyPlacement` and `HierarchyDiscovery` are the pipeline's fields (`engine/pipeline.ts` imports them from here).
- **Ranks are numbers**, exact below 2^53, which TALA's limits never reach (D778).
- **Built on #1471's `layoutgraph` files:** the subgraph split, the edge abductions, `copyEntitiesFrom`, `detachPlacementNears`, `setGraphReference`, `nodesCenter` and `limits/optimization.ts`.

What #1468 added to `layoutgraph`: `hierarchy-access.ts` (from `hierarchy_access.go`: `forcesHierarchy`, `replaceEdgesUnchecked`, `uniformSpacing`, `hierarchyRankWeight`, `setHierarchyRankWeight`).

## Trees

`trees/` (#1469, with #1471's part) is TALA's `internal/trees`. The `PreprocessTrees` stage runs `treesPreprocess`: it takes the trees out of the graph (`extractTrees`), puts back the ones that do not branch (`putBackNonBranchingTrees`) and records what is left in `graph.trees` and `graph.nodeToTree`. `NodePlacement` puts the trees back round their sentinels with `treesPlace`.

| TS file | Go file | Holds |
| --- | --- | --- |
| `types.ts`, `traversal.ts`, `geometry*.ts` | `types.go`, `traversal.go`, `geometry.go` | the edge directions, `descendants`, the tree layout kernel (#1471) |
| `layout.ts` | `layout.go` | `treesPlace`, `placeTrees`, `buildPlacementTrees` (#1471); `treesPreprocess`, `preprocessTreesWithWorkLimit`, `putBackNonBranchingTrees` |
| `layout-place-tree.ts` | `layout.go` | `placeTree`, `placeAtOrientationGuarded`, `positionTreeEdgeLabels` (#1471) |
| `layout-extract.ts` | `layout.go` | `extractTrees`, `extractTreesInContainer` (split into the steps `newExtraction`, `markTerminals`, `visitFringeNode`, `mergeRootsBelow`, `collectRoots`) and `handleTreeSubgraph` |
| `preprocess-helpers.ts` | `preprocess_helpers.go` | the guarded helpers: tree and graph surgery, `treeContainerRdfsOrder`, `candidateTreeRoots`, `reverseTreeChain` and the rest |
| `testing/tree-graphs.ts` | `domain_test.go`, `atomicity_test.go`, `test_helpers_test.go` | the graphs and the rollback check of the specs |

- **Preflight.** Go's `Preprocess` and `Place` first call `layoutgraph.Validate(ctx, …)`, the engine's topology preflight. It changes nothing on a valid graph; #1479 ported it, and both call it.
- **Cancellation.** Go's tests that cancel or panic through the context are not ported; `atomicity.spec.ts` fails the run from a probe on the graph or lets the work limit end it, and checks the same exact rollback.
- **Evidence beyond the eight stage cases.** All 53 inputs with distinct names were run as stage cases: `PreprocessTrees` matches on each. Four reach code the eight do not and are kept as `generated/trees/<case>.json` (`tree-cases.spec.ts`): a table that keeps its component out of every tree (`sql_tables`), the merge of tree parts at a sentinel (`tree_sentinel_merge`) and sequence sentinels and near terminals (`dejitter_sequence`, `edge_balance_2`).

## Routing

`routing/` is TALA's `internal/routing`. The four routing tickets fill it one after another: #1474 the visibility graph (OVG), #1475 route search, #1476 coordination, self-loops and the `EdgeRouting` stage, #1477 post-processing. Each adds its own files and its exports to `routing/index.ts`; a later ticket may add to an earlier ticket's file where Go has the function in that file (for example `tunnel.ts`), and changes nothing else in it.

### Files

A TS file is named after its Go file. A Go file longer than the readability limits is split into files that share its name as a prefix; each file's header names the Go file and functions it holds.

| TS file | Go file | Holds |
| --- | --- | --- |
| `ovg.ts` | `ovg.go` | the `OVG` record, `PointMap` and `FloatSet` (Go's float-keyed maps), `addOVGNode`, `connectOVG`, `removeIsolatedNodes`, `reindexOccupiedPoints` |
| `ovg-build.ts` | `ovg.go` | `buildOVGFromGraph` and its variants: the entry #1476 calls for each subgraph |
| `ovg-points.ts`, `ovg-edge-points.ts`, `ovg-boundaries.ts`, `ovg-connect.ts`, `ovg-json.ts` | `ovg.go` | the build's steps and the JSON form (`serializeOVG`, the routing snapshot) |
| `ovg-node.ts`, `ovg-edge.ts`, `ovg-lines.ts` | the same names | OVG nodes with their port roles, edges, line grouping |
| `ovg-resource.ts`, `ovg-index.ts` | `ovg_resource.go` | the build guard and limits; the port, proximity and fixed-overlap indexes |
| `ovg-fastpath.ts`, `ovg-fastpath-loops.ts` | `ovg_fastpath.go` | the counted predicates and the loops that use them |
| `ovg-hierarchy.ts`, `ovg-hierarchy-levels.ts` | `ovg_hierarchy.go` | hierarchy lanes |
| `ovg-edge-set.ts` | `ovg_edge_set.go` | `OVGEdgeSet`, for route search |
| `ovg-crossing-index.ts` | `ovg_crossing_index.go`, `ovgEdgeSlot` of `route_search_index.go` | the crossing index of route search; `OVGRouterShared` (with its point classes, #1475) and `newOVGRouterShared` |
| `tunnel.ts` | `tunnel.go` | the tunnels the build makes; the route-guard variants `tunnelRangesBetweenGuarded` and `isDescendantOfWithRouteGuard` (#1476), which #1477 calls |
| `tree-routes.ts` | `tree_routes.go` | a tree edge's S-shaped path |
| `geometry.ts`, `tuning.ts`, `work.ts` | the same names | segment tests, tuning constants, the `WorkBudget` interface and `chargeSkippedRouteWork` |
| `ovg-edge-router.ts` | `ovg_edge_router.go` | the `OVGEdgeRouter` record, `newSharingOVGEdgeRouter`, `sortEdges` (#1475) |
| `ovg-edge-router-search.ts`, `ovg-edge-router-search-hop.ts` | `ovg_edge_router.go` | `search`: its setup and queue; one hop's rules and costs, `routesBlockTraversal` |
| `ovg-edge-router-routes.ts`, `ovg-edge-router-ports.ts`, `ovg-edge-router-generate.ts`, `ovg-edge-router-quick.ts` | `ovg_edge_router.go` | `addRoute`, `findOverlappingRoutes`, `bestRoute`; `usedPorts`, `centerSymmetricalPorts`, `tablePorts` and the cluster arrangement; `generateRoutes` and the router's `routeLine` (`routerRouteLine`); `quickRoute` |
| `slingshot.ts`, `slingshot-flight.ts`, `slingshot-routes.ts` | `slingshot.go` | `slingshot` and `preferLaunchingVertically`; the flight rules and `RouteChecker`; the L and S searches |
| `priority-queue.ts`, `route-search-index.ts`, `route-search-scratch.ts` | the same names | the queue; the point classes and edge flags (`RouteSearchIndex`); the search state |
| `route-search-guard.ts`, `route-stage-guard.ts`, `snapshot.ts` | the same names | `RouteSearchWorkGuard` and its limits; `RouteWorkGuard`, the route mutation snapshot and the atomic stage runners, `stableSortRouteValues` |
| `route.ts`, `cost.ts`, `turns.ts`, `route-directions.ts`, `route-label-boxes.ts`, `cluster-route-guard.ts` | the same names | `Route`; the crossing test; the ideal turn axes; `hasOpposingSegment`; node label obstacles; `estimateRouteCostGuarded`, `routeIntersectsNodeGuarded` |
| `standalone-route-guard.ts` | `standalone_route_guard.go` | the helpers route search calls; #1477 adds the post-processing ones |
| `coordinator-flavors.ts`, `coordinator-route-line.ts`, `coordinator-edge-overlap.ts` | `coordinator.go` | the flavors and `GenerateRouteResponse`; `routeLineGuarded` and `routeLine`; `edgeCanOverlapEdges` and `directedEdgesCanOverlap` (and `hasSharpAngleToBorder`). The rest of `coordinator.go` is #1476's (the rows below) and #1477's (see the coordinator bullet below) |
| `coordinator-workers.ts`, `coordinator-finalize.ts` | `coordinator.go`, `flavors_nosched.go` | the flavor workers and their responses (`generateRouteFlavorResponses`, `successfulRouteFlavorResponses`); `prepareSelectedRoutes`, `finalizeSelectedRoutes`, `applyRouteUpdates`, `reorderSelectedRoutes` (#1476) |
| `coordinator-sentinel.ts`, `coordinator-tree-captions.ts` | `coordinator.go` | `routeSentinelEdge` and `routeInSShape`; `obscuresOpposingTreeCaptions` and `treeCaptionsClearNodes` (#1476) |
| `coordinator-route-edges.ts`, `coordinator-additional.ts` | `coordinator.go` | `routeEdgesWithResourceGuards`; `routeAdditionalEdgesWithLimits` and `routeAdditionalEdgesWithResourceLimits` (#1476), which no render reaches (their Go caller `RouteEdges` is not ported, D783): they stay for the reroute cases of the conformance harness |
| `graph-stage.ts`, `route-stage-guard-bounds.ts` | `graph_stage.go`, `route_stage_guard.go` | `routeGraph`, `routeGraphWithWorkLimit` and `GraphRouteOptions`; `routeStageGraphBoundingBox` (#1476) |
| `loop-router.ts`, `standalone-router.ts` | the same names | `makeLoopRoute`; `hasCompleteEdgeRoute` (#1476). `RouteEdges` itself is not ported: see below |
| `errors.ts` | none | `RoutingError` for Go's plain error values, and `isRoutingResult`, which tells them from a panic |
| `coordinator-straight-fallback.ts`, `coordinator-reorder-duplicates.ts`, `coordinator-crosshatch.ts` | `coordinator.go` | the `StraightEdgesFallback`, `ReorderDuplicates` and `Crosshatch` stages with their helpers (#1477) |
| `standalone-route-guard-straight.ts`, `standalone-route-guard-reorder.ts`, `standalone-route-guard-trace.ts` | `standalone_route_guard.go` | its post-processing helpers: `tryStraightEdgeFallbackGuarded`; `reorderDuplicatesInEdgesGuarded`, `edgeIsStraightGuarded`, `edgeHasOverlappingEndGuarded`, `reverseEdgeRouteGuarded`; `traceToShapeBorderGuarded` (#1477) |
| `edge-simplify.ts` | `edge_simplify.go` | the `SimplifyEdgeRoutes` stage, `simplifyPoints`, `sameRouteDirection`, `lineIntersectsUnrelatedNode`, `orthogonalSegmentEntersNode` (#1477) |
| `swap-ports.ts`, `swap-ports-points.ts`, `swap-ports-refine.ts`, `swap-ports-adjacent.ts`, `fan-ports.ts` | `swap_ports.go`, `fan_ports.go` | the `SwapEdgePorts` stage (`swapAllEdgePorts`); `pointsAt`, the U, S and L tests and the guarded route edits; `refineEdgeGuarded`; `swapEdgesOnAdjacentSides`; `orderHierarchyFanPorts` (#1477) |
| `postprocess.ts`, `postprocess-balance.ts`, `postprocess-balance-batch.ts`, `postprocess-cluster-branching.ts` | `postprocess.go` | the `BalanceEdgeSegments` stage and `isSpecialEdgeForBalancing`; `balanceRegularEdgesGuarded`, its rounds and its batches; the `FixClusterEdgeBranching` stage (#1477) |
| `balance-route-guard.ts`, `balance-crossings.ts`, `port-interior-balance.ts` | the same names | the balance helpers and `checkBalanceOrder`; `balanceReversalRemovesCrossings`, `balanceCollinearOverlap`; the fixed-port balance, `copyRoutePoints`, `changedRouteIsClear` (#1477) |
| `trace.ts`, `trace-stage.ts` | `trace.go` | `traceToShapeBorder`, `routeTouchingPins`; the `TraceEdgesToShapeBorder` stage (#1477) |
| `nudge-channels.ts`, `nudge-channels-problem.ts`, `nudge-channels-solve.ts`, `nudge-channels-safety.ts`, `nudge-channels-stage.ts` | `nudge_channels.go` | `channelCoordinate`, `channelInventoryIsClosed`; the channel problem; its solution; the proposal checks; the `NudgeEdgeChannels` stage (#1477) |
| `shortcut-routes.ts`, `shortcut-routes-geometry.ts`, `shortcut-routes-safety.ts`, `shortcut-routes-clearance.ts` | `shortcut_routes.go` | the `ShortcutEdgeRoutes` stage; the route geometry; `shortcutGeometrySafe` and the contact checks; the wall, parallel and label clearances (#1477) |
| `labeled-lanes-box.ts` | `labeled_lanes.go` | `routeLabelBox`, which the shortcut pass calls |
| `hierarchy-fan-clearance-obstacles.ts`, `hierarchy-fan-clearance.ts` | `hierarchy_fan_clearance.go` | the marker boxes, `FanObstacles` with its `clear` check and the face helpers, which the refinements share; `refineHierarchyFanPorts` (#1480) |
| `hierarchy-corridors.ts`, `ordinary-detours.ts`, `ordinary-fan-lanes.ts`, `selected-label-clearance.ts`, `reciprocal-lanes.ts` | the same names | `refineHierarchyCorridors`, `refineOrdinaryDetours`, `refineOrdinaryFanLanes`, `refineOrdinaryLabelRoutes` with `labelInk`, `straightenLabeledReciprocal` (#1480) |
| `labeled-lanes.ts`, `labeled-lanes-paint.ts` | `labeled_lanes.go` | `canRefineLabeledLanes`, `refineLabeledLanes`; the lane boxes and their checks (#1480). The root package's `refineSelectedRoutes`, which runs them all, is `adapter/selected-routes.ts` |

Changes to the cut of the epic, made here:

- `ovg_fastpath.go` is #1474's, not #1475's, because the build cannot run without it.
- `route_stage_guard.go` (the stage's `routeWorkGuard`, which the build guard's `aggregate` is) and `snapshot.go` (route mutation snapshots) are #1475's: `route_search_guard.go` asserts its aggregate is a `routeWorkGuard`, and #1475 ports "the route guards".
- Route search calls parts of other files, so #1475 ports them in files of their own: the straight line and the overlap predicates of `coordinator.go` (`coordinator-route-line.ts`, `coordinator-edge-overlap.ts`, with the flavors in `coordinator-flavors.ts`), the search helpers of `standalone_route_guard.go` and all of `cluster_route_guard.go`. `slingshot.go` is part of route search: `generateRoutes` tries it before the search.
- The `selected_routes.go` family is not a pipeline stage: `hierarchy_corridors.go`, `hierarchy_fan_clearance.go`, `ordinary_detours.go`, `ordinary_fan_lanes.go`, `selected_label_clearance.go` and `labeled_lanes.go` are called only from the root package's `selected_routes.go` (and `ordinary_fan_lanes.go` also from `adapter.go`), which refines the routes after seed selection. They are adapter-level; #1480 checked them and ported them (D785).

### What the later tickets can rely on

#### The visibility graph (#1474)

- **The OVG is exact.** `harness/ovg-case.ts` in the conformance suite builds each routed subgraph's OVG from the oracle's state before an `EdgeRouting` stage, and `ovg.spec.ts` compares it with the stage's routing snapshot: all 17 checks match on the eight stage cases. The oracle records each subgraph's nodes, edges and nearby nodes (`ovgInputs`) and checks that its own build of them is the snapshot.
- **The OVG's lists are Go's.** `ovg.nodes`, `ovg.edges`, each node's `edges` and `ovg.ports` hold their members in the order Go appends them, wherever Go's order does not come from a map. `ovg.ports` iterates in insertion order, one of the orders Go's map allows; neither the build's result nor route search's depends on it.
- **Points are shared as Go shares them.** An `OVGNode` holds its `point` object (Go embeds a `*geo.Point`); `node.point.x` is Go's `node.X`. `-0` is kept where Go keeps it, and `PointMap` and `FloatSet` key by value as Go's maps do.
- **Guards.** `OVGBuildGuard` charges exactly what Go's charges and fails at the same unit. Its optional `aggregate` (a `WorkBudget`) is the routing stage's guard, which Go finds in the context. Every `WorkBudget` reports its `remaining` room, which the build guard reads to charge a batch of steps as single steps would (Go's `syncStageRoom`), and refuses a charge that does not fit without counting it, as Go's guards do. The build guard's counts (work, nodes, edges, candidates) match the oracle's after every subgraph of the stage cases (`ovg.spec.ts`).
- **Sorting.** Go's unstable sorts are not stable. Every `sort.Slice`, `slices.SortFunc`, `xsort.Func`, `slices.Sort` and `sort.Float64s` is ported with `go-sort/`'s `pdqsort` (`sortSlice`, `sortFloat64s`, and `xsort/`'s `sortFunc` and `sortOrdered`), and every `xsort.StableFunc`, `slices.SortStableFunc` and `sort.SliceStable` with its `stable` (`sortStableFunc` of `xsort/`, `sortSliceStable`). Both run Go's algorithm comparison for comparison: `sort-vectors.spec.ts` checks them against Go, with ties and with a comparison that is no order. Never `Array.prototype.sort`: it gives Go's order only for a stable sort with a consistent comparison.
- **Constants and limits.** `tuning.ts` is the whole of `tuning.go`. `MAX_ROUTE_SEARCH_WORK_UNITS` is in `route-search-guard.ts`; `ovg-hierarchy.ts` imports it for the lane estimate.

#### Route search (#1475), for #1476

- **The search is exact.** Before each `EdgeRouting` stage of the stage cases, the oracle runs `routeEdgesWithResourceGuards` on a clone of the graph up to the flavor responses and records, for each routed subgraph (`routeSearch`, beside `ovgInputs`), the routes the coordinator had before the search (tree and loop routes), the edges left to search, and for each flavor router its work before it was made, after it was made and after `generateRoutes`, its routes and their distance. `packages/conformance/src/tala/route-search.spec.ts` makes and runs the routers as Go does and matches every subgraph: every route, node for node, every distance and every work count. Three route cases (`generated/routes/`: `ovg/sql_tables` and TALA's benchmarks `18tables` and `tables_slow_edge_routing`) add tables; the two benchmarks have edges that end at table columns (66 and 58), which no stage case has; the largest search there is about ten million work units, and it matches too. #1476's coordinator can call the routers and trust what they return.
- **Making and running a flavor router**, as `routeEdgesWithResourceGuards` does:

  ```ts
  import {
    generateRoutes, MAX_ROUTE_SEARCH_WORK_UNITS, newOVGRouterShared, newSharingOVGEdgeRouter,
    releaseRouterScratch, RouteSearchWorkGuard,
  } from './routing/index.ts';

  const shared = newOVGRouterShared(); // Go's `var shared ovgRouterShared`
  const guard = new RouteSearchWorkGuard(flavor, MAX_ROUTE_SEARCH_WORK_UNITS, stageGuard);
  const router = newSharingOVGEdgeRouter(guard, ovg, subgraph, existingRoutes, unroutedEdges, shared);
  const response = generateRoutes(router, true); // Go's GenerateRouteResponse, with `err`
  releaseRouterScratch(routers);
  ```

  Go runs the flavor workers in goroutines; under `scheduler.none`, which the oracle uses, they run one after another, as the port's must: make all routers first (they share `shared`), then run each. `generateRoutes` does not throw an error Go returns: a work limit or a failed search is the response's `err`, as in Go. It does throw what Go would panic on. A `RouteStageWorkLimitError` in a response is the stage aggregate's, which `successfulRouteFlavorResponses` must not swallow; a `RouteSearchWorkLimitError` is the flavor's own.
- **Guards.** `RouteSearchWorkGuard` (Go's `routeSearchWorkGuard`) charges its aggregate, the stage's `RouteWorkGuard`, unit by unit, except when the aggregate has the default stage limit and the guard the default flavor limit: then, as in Go, it charges the aggregate only in `finish()` (`deferAggregate`). `generateRoutes` finishes its guard; a router that fails to be made finishes it too. `RouteWorkGuard` is the stage guard of every routing stage (`MAX_EDGE_ROUTING_STAGE_WORK_UNITS` for `EdgeRouting`, `MAX_ROUTE_STAGE_WORK_UNITS` for post-processing); pass it to the OVG builds as their aggregate. `unboundedRouteWork(location)` is Go's guard without a budget. `RouteWorkGuard` has no `check` or `finish`: Go's only poll the context. Where Go charges a step per slot of a route's capacity (`captureRouteMutations`), the port charges one per point, the per-element rule of D777; after routing, Go's routes often have spare capacity, so a stage guard's `used` can be lower than Go's. Compare stage work counts with that in mind.
- **Errors.** Go's plain error values are `RoutingError`; `isRoutingResult(error)` says whether a thrown value is one Go returns (a work or resource limit, an invariant, a routing error) rather than a panic. Catch only those where Go checks `err`.
- **Atomic stages.** `runAtomicRouteStage`, `runAtomicRouteStageAfterPreflight`, `runAtomicRouteStageWithGuard` and `runAtomicRouteStageWithValidatedGeometry` are Go's, with the rollback of `captureRouteMutations` (positions, graphs, routes with their point identities, labels, the cell size and routing costs). Call them under Go's names. Go's `runAtomicRouteStage` runs `layoutgraph.Validate` first, the topology preflight, and so does the port (#1479).
- **`coordinator.go` is three tickets'.** #1475 has `GenerateRouteResponse` (lines 21-27), the flavors, `unboundedRouteWork`, `routeLine`, `routeLineGuarded`, `edgeCanOverlapEdges`, `directedEdgesCanOverlap`, `isVerticalOrHorizontalOverlap`, `maxSideLength` (1097-1558) and `hasSharpAngleToBorder` (1703-1741). #1477 has the straight-edge fallback (`straightEdgeFallback…`, `StraightEdgesFallback`, `straightEdgesFallbackFrom`, 1560-1702) and `ReorderDuplicates`, `Crosshatch` and its helpers (1743-2009). #1476 has the rest (1-1096): the flavor workers and responses, route selection and finalization, `routeEdgesWithResourceGuards`, `routeAdditionalEdges…`, the sentinel routes and `routeInSShape`. Each adds files prefixed `coordinator-`.
- **For the coordinator:** `routeLine` and `routeLineGuarded` (a `RouteLine`, or `INVALID_CANDIDATE`), `edgeCanOverlapEdges`, `directedEdgesCanOverlap`, `isVerticalOrHorizontalOverlap`, `maxSideLength`, `hasSharpAngleToBorder`, the flavors (`SHORTEST_TO_LONGEST` and the rest) and `GenerateRouteResponse` are in `coordinator-*.ts`; add the rest of `coordinator.go` in files with that prefix. `estimateRouteCostGuarded` and `routeIntersectsNodeGuarded` are in `cluster-route-guard.ts`, the guarded helpers in `standalone-route-guard.ts`, `canSwapEdgesGuarded` and `createSegmentEndpoints` in `route.ts`, `stableSortRouteValues` in `route-stage-guard.ts`.
- **Routing round node labels.** `considerNodeLabels` is off on a new router. Go sets it in one place, `routeAdditionalEdgesWithResourceLimits` (coordinator.go:904), on each router it makes; `coordinator-additional.ts` (#1476) sets `router.considerNodeLabels = true` there, or routes ignore placed node labels without any spec noticing. The search's label-box cost (`RouteLabelBoxes`) is ported and waits for that.
- **Elsewhere, or left out:** `routeStageGraphBoundingBox` of `route_stage_guard.go` is in `route-stage-guard-bounds.ts` (#1476), beside its one caller, `routeGraphWithWorkLimit`, because it needs `graphbounds/`. Go's search telemetry (`SearchTelemetry`) only records each flavor's total for calibration runs; `guard.used` is that total. Go's pooled scratch is the router's own (`route-search-scratch.ts`), released by `releaseRouterScratch`.
- **Table ports.** `tablePorts` returns sets. `slingshot` returns before it for an edge with a table column, and the search only asks whether a port is in a set, so Go's map order never shows.

The Go unit tests of these files are ported as specs beside them. Go's cancellation tests have no counterpart (the port has no context), Go's tests that compare the counted loops with the stepped reference of `ovg_stepped_test.go` are replaced by the OVG snapshots, and the tests that route a whole graph (`routeEdges`) or run the flavor workers are #1476's, ported beside its files.

#### Coordination (#1476), for #1477

- **The stage is exact.** `EdgeRouting` (`engine/stages/edge-routing.ts`, `routeGraph` of `graph-stage.ts`) leaves the oracle's graph on both of its runs of all eight stage cases (`stages.spec.ts`) and of the four route cases (`edge-routing.spec.ts` of the conformance suite): tables with edges at columns, and self-loops on every shape. The OVG it hands its observer after each subgraph is the routing snapshot the oracle took there, so its own split and its choice of nearby nodes are Go's too. Post-processing starts from Go's routes.
- **What a routed edge holds.** `edge.points` are new points (`createSegmentEndpoints`): the two ports and the turns between. A self-loop's points are `loops`' and its label sits at `OUTSIDE_TOP_CENTER`. The cell size is computed on each subgraph, a graph of its own, so the whole graph's `cellSize` is untouched. Every node's `graph` is the whole graph again after the stage, also after a failure.
- **Atomic.** `routeGraphWithWorkLimit` runs under `runAtomicRouteStageWithValidatedGeometry`: a throw restores every route, position, owner, the cell size and the routing costs. The stage's `RouteWorkGuard` is the aggregate of the OVG builds and of every flavor's search guard. `routeGraph` returns the new value of the pipeline's `edgeRoutingComplete`; a later run with complete routes and no `forceReroute` only validates them.
- **Observers.** `GraphRouteOptions.observer` (Go's `SubgraphRouteObserver`) and `completionObserver` are plain functions. The pipeline passes none: Go's are for routing snapshots, which are developer tooling.
- **Flavor workers run one after another**, in the declared order, as Go's do under `scheduler.none`. A worker that throws is Go's panic: the attempt ends with an `InvariantError` that names the flavor, and no later worker runs. Go under `scheduler.none` runs the later workers to their end on a live context (`startRouteFlavors` returns before the collector, which alone cancels). The early stop cannot be seen: the error is the same (the panic of the lowest declared index, since Go's collector sorts by index first), no route is selected either way, routing draws no random numbers, and the units the later workers would charge go to guards that end with the failed stage.
- **Tree edges and loops are routed by rule** before the search (`routeSentinelEdge`, `loops`' `route`). A sentinel edge whose S shape the OVG does not hold is left to the search. The tree fallback (a trunk that would carry several arrowhead captions at one port) is in `coordinator-route-edges.ts`; oracle cases reach the split and the fallback (`generated/labels/tree_captions_*`, #1493, but not the decision of `obscuresOpposingTreeCaptions` past its one-bend check), and specs carry the rest: the ported Go test, on a tree made by hand until #1469 ports `trees.Preprocess`, with cases that keep and that give up the shared port (`coordinator-route-edges.spec.ts`), and direct specs of each branch of the caption checks and of the flavor selection (`coordinator-tree-captions.spec.ts`).
- **The standalone router.** Go's `RouteEdges` (standalone_router.go) reroutes chosen edges for D2's editor; the spec leaves it out. Its coordinator, `routeAdditionalEdgesWithLimits`, is ported, because it is the one place that sets `considerNodeLabels`: `reroutes.spec.ts` of the conformance suite reroutes laid-out graphs with it and matches Go's routes and build guard counts, with node labels and without, and in `cases/node_label_detour` a node label changes a route. The rest of `RouteEdges` is post-processing on the chosen edges (`tryStraightEdgeFallbackGuarded`, `balanceRegularEdgesGuarded`, `traceToShapeBorderGuarded`, `reorderDuplicatesInEdgesGuarded`, then `labeling.placeNewEdges`); if a diagram type ever needs it, it is those calls after #1477.
- **For #1477:** `tunnelRangesBetweenGuarded` and `isDescendantOfWithRouteGuard` (`tunnel.ts`) for `swap_ports.go` and `Crosshatch`; `treeEdgeMap` and `addIsolatedTreeEdges` (`layoutgraph/tree-edges.ts`) for `straightEdgesFallbackFrom`; `hasCompleteEdgeRoute`; `isWithinBounds` (`layoutgraph/routing-access.ts`); `canSwapEdgesGuarded` and `reorderSelectedRoutes` show how parallel routes trade edges, which `ReorderDuplicates` does on points.
- **`graphbounds/`** is all of `bounds.go`, ported here for `routeStageGraphBoundingBox` and checked against layoutgraph's bounds by Go's parity tests (300 random node sets included). Its `nodesBoundingBox` is Go's `graphbounds.BoundingBox`: `layoutgraph/bounds.ts` has a `boundingBox` already.
- **Go tests not ported:** those of a context (cancellation, panics injected through `ctx.Err`), of goroutines (`TestRouteFlavorPanicCancelsAndDrainsWorkers`, which Go skips without a scheduler), of routing snapshots, and of `RouteEdges` (standalone_router_test.go but `TestRouteAdditionalEdgesIndexesInjectedRouteNodes`, standalone_table_ports_test.go, `TestRouteEdges` of graph_test.go). `TestTreePathAlignment` waits for `trees.Preprocess` (#1469).

### Post-processing (#1477)

- **Exact on every input.** The ten stages match the oracle on all eight stage cases (`stages.spec.ts`) and on the post-processing records (`postprocess-cases.spec.ts`). Run alone on the stage files of all 84 TALA inputs (the 62 cases of `internal/testdata`, its 19 benchmark inputs and the 3 Mermaid inputs of the conformance suite, not committed), all 840 stage runs match. Inputs where Go changes something: `BalanceEdgeSegments` 72, `StraightEdgesFallback` 60, `TraceEdgesToShapeBorder` 40, `SwapEdgePorts` 21, `NudgeEdgeChannels` 8, `FixClusterEdgeBranching` 1. No TALA input changes `Crosshatch`, `SimplifyEdgeRoutes`, `ReorderDuplicates` or `ShortcutEdgeRoutes`; small random inputs change the first three, and five of them are post-processing records (`generated/postprocess/`). `ShortcutEdgeRoutes` changes in no pipeline input, so it stays in `harness/unchanging-stages.ts`; its proof is its ported Go tests and Go's results on built graphs (`generated/routing/postprocess-built.json`), which also decide what no pipeline input reaches in the other stages: the 3D and multiple ends and the pinned pair of `TraceEdgesToShapeBorder`, `orderHierarchyFanPorts`, and the branches a mutant of the port could change unseen.
- **No context.** Go passes the guard's context to `quality.Inspect` and polls it between steps; the port has no cancellation, so neither. Every stage runs under `runAtomicRouteStage` (or its own rollback, as in Go) with `MAX_ROUTE_STAGE_WORK_UNITS`, and its rollback is checked by the ports of `post_route_atomicity_test.go`: a guard that watches the route at every charge stands in for Go's context observer (`coordinator-spec-helpers.ts`).
- **Shape outlines.** TALA's `nodeshape.Shape` embeds d2's `Shape` interface, which does not promote d2's unexported `traceBorder`, so d2's `TraceToShapeBorder` always searches `Perimeter()` for TALA's shapes. That search is what `shape/trace.ts` ports; the border tracer and d2's `internal/geomath` are not ported. A scratch run of d2's `lib/shape` on js/wasm (72,000 traces over 24 types) matched the port bit for bit; `shape/trace.spec.ts` keeps 35 of Go's results.
- **Names.** A routing stage's Go name (`routing.BalanceEdgeSegments`) camelCased is the name of its stage file's export (`engine/stages/balance-edge-segments.ts`), which the frame fixes. Two exports of one name fail the structural audit, so routing's take Go's package as a prefix: `routingBalanceEdgeSegments`, `routingCrosshatch` and so on (`swapAllEdgePorts` needs none), and routing's `traceToShapeBorder` is `routingTraceToShapeBorder` beside d2 shape's `traceToShapeBorder`.
- **Shape types are d2's names** (`'Diamond'`, `'Square'`, `'Table'`), as `node.shape.type` holds them.
- **`quality.Inspect`** (`quality/inspection.ts`, `inspect(graph)`) is ported here, because balancing, nudging and the shortcut pass call it. #1479 added scoring beside it.
- **Map order.** Where Go walks a map and the order can change nothing (each side's swaps, a nudge proposal's writes), the port walks insertion order and the file header says why. In `FixClusterEdgeBranching` it can: a node's clusters are scored one after another and each reads every route's cost. The port walks them in insertion order, one of Go's orders, and the goldens do not depend on it ([D781](../../v13/docs/decisions/D781.md)). Go's maps keyed by a value (`map[layoutgraph.EdgeSegment]bool`, the balance ranges) are keyed by that value here.
- **Work units after a route shrinks** are charged per point, where Go charges per slot of capacity. `NudgeEdgeChannels` and `ShortcutEdgeRoutes` swallow their limit error, so at the limit Go and the port could return different drawings; no admitted input comes near the limit ([D781](../../v13/docs/decisions/D781.md)).
- **For #1480:** `shortcutInputTooLarge`, `shortcutOrthogonal`, `shortcutLength`, `shortcutBends`, `shortcutGeometrySafe`, `shortcutSegmentsMeet`, `shortcutLabelBoxes`, `channelCoordinate`, `channelInventoryIsClosed`, `isEdgeUShaped`, `isEdgeSShaped`, `pointsAt`, `changedRouteIsClear`, `sameRouteDirection` and `routeLabelBox` are exported for the `selected_routes.go` family; `shape/trace.ts`'s `traceToShapeBorder` for `step_connectors.go`. The standalone router's post-processing (`tryStraightEdgeFallbackGuarded`, `balanceRegularEdgesGuarded`, `traceToShapeBorderGuarded`, `reorderDuplicatesInEdgesGuarded`) is ported too.

## Conventions

These hold for every ported file. They are what #1466 settled (D775).

- **Names.** Go's names in camelCase. A method `(n *Node) AddNear(o)` is a function `addNear(node, o)` in the file named after its Go file. Where a method and a function of another folder share a name, the method takes its receiver's name (`setNodeNumColumns` beside `nodeshape`'s `setNumColumns`): two exports of one name fail the structural audit. Records are plain objects made by `newGraph`, `newNode`, `newEdge`. Fields Go leaves unexported are plain fields: outside their folder, write them only where Go has an exported function for it.
- **nil.** Go's `nil` is `undefined`. The root container, Go's `nil` node, is the map key `undefined` and the id 0.
- **Maps and sets.** `map[*Node]T` is `Map<Node, T>`, keyed by the object. A JavaScript map iterates in insertion order, which is one of the orders Go allows. Where Go sorts before it iterates, sort.
- **Pointers.** A `*geo.Point` is a mutable `{ x, y }`. Share the object where Go shares the pointer, and copy where Go calls `Copy`.
- **Ids.** `EntityId` is a `number` when it is a safe integer and a `bigint` otherwise (`layoutgraph/id.ts`). The adapter's ids are small numbers. Vessel ids come from `Int63` and are beyond 2^53: make them with `entityId(random.int63())`. Compare with `===`, order with `compareEntityIds`.
- **Errors.** Go returns errors, the port throws them. `invariant.ErrViolation` is `InvariantError`. A work limit is `WorkLimitError`. A rejection that Go tests with `errors.Is` to choose a branch (`ErrInvalidCandidate`) stays a return value. **A Go panic is `GoPanic`** (`go-runtime/panic.ts`: an explicit `panic`, a nil dereference, an index out of range), never a `TypeError` or `RangeError`: those are left for the port's own argument checks and for what the runtime throws, so that seed coordination can recover the one as Go does and report the other (D786).
- **Context.** A Go function that takes `ctx context.Context` takes a `RunContext` first (`layoutgraph/run-context.ts`). It holds the run's transaction work guard, which Go keeps in its context. There is no cancellation: a run stops only when a work guard's limit is passed.
- **Work.** `new WorkGuard(location, limit)`, then `step()` and `add(n)`, as in Go. Keep every charge: the limits are TALA's way to stop a run, and the fallback to `layered` depends on them.
- **Arithmetic.** Plain IEEE 754 in Go's order of operations, never fused (D774). `Hypot`, `Pow`, `Atan2`, `Sin`, `Cos`, `Mod`, `Round` and the functions they call come from `go-math/`, not `Math`. `Sqrt`, `Floor`, `Ceil`, `Trunc`, `Abs`, `Min` and `Max` are exact, so they are `Math.*`.
- **No module state.** A generator, a guard and any scratch storage belong to the run. Go's pools (`typedpool`, `sync.Pool`) become fields of the pipeline, the graph or the `RunContext`.
- **Slices.** A Go slice whose header and backing array a snapshot keeps is the array object and its elements. Where Go charges a unit per slot of a slice's capacity, charge one per element: an array has no spare capacity (D777).
- **Readability limits hold.** Long Go functions are split. The goldens check each split.

## Licence

The package is under three licences (D818), `MPL-2.0 AND BSD-3-Clause AND MIT`; `LICENSE` holds the MPL-2.0 text and `NOTICE` the copyright lines, the notices Go keeps and the BSD and MIT texts. Every file starts with the header of its class, and a blank line after the header (without it, `tsc` drops the header from `dist` when the next line is an `import type`):

| Class | Licence | Header |
| --- | --- | --- |
| Ported from TALA or from the parts of D2 it uses (`lib/geo`, `lib/label`, `lib/shape`, `lib/svg`, `lib/xsort`, `d2target`), and specs and helpers that port TALA's Go tests | MPL-2.0 | MPL Exhibit A, then `// Ported from TALA (d2 d2layouts/d2talalayout/<file>), Copyright 2022 Terrastruct Inc.` (or `d2 (lib/<file>)`) |
| Ported from Go 1.27.4's standard library (`go-math/`, `go-rand/`, `go-sort/`, `packing/parse-float.ts`) | BSD-3-Clause | `// Copyright <years> The Go Authors. All rights reserved.` with the years of the Go files it comes from, and the line that points at `NOTICE`. `exp.ts` and `log.ts` keep Sun's notice and `atan.ts` and `sin.ts` the Cephes notice, word for word, as Go does |
| Mermaid's own: the adapter's own files, the size cap, the plugin, the index files, the schema and its generated module, specs of the port's own | MIT | `// Mermaid's own code, under the MIT License: see the NOTICE file.` |

A new file takes the header of what it holds: a file with any line ported from TALA, a TALA test helper included, is MPL-2.0. Its own "Ported from" line stays below the header, as before. `src/licence-headers.spec.ts` fails a file without one of the three, an MIT note on a file whose comments say it is ported, a Go file without the notices Go keeps, and a header that `tsc` would drop. `pnpm check:licenses` fails MPL-2.0 code anywhere but here, `packages/conformance/src/tala` and `tools/tala-oracle`. The headers are plain `//` comments, which a minifier drops; the engine chunk keeps one `/*!` notice (`adapter/engine.ts`) that names the licences and where the source of each version is (MPL-2.0 §3.2).

## Go's runtime

The vectors are in `packages/conformance/src/tala/generated/vectors/`, and `packages/conformance/src/tala/vectors.spec.ts` checks every value bit for bit.

- A generator is a value: `new GoRand(seed)`. Two with one seed give one stream, and no module state is shared. `draws` counts the steps it has taken, as the oracle counts them, and `discard(n)` takes `n` steps: a stage test uses both to start a stream where its stage found it.
- The `math` ports follow Go's pure-Go source, which is what Go runs on `js/wasm`, where the oracle ran. Constants that Go folds at arbitrary precision (`3*Pi/4`, `4/Pi`, `1/Ln2`) are written as their rounded value in `src/go-math/consts.ts`.
- A NaN is any NaN: JavaScript does not keep the payload.

### Int64: paired 32-bit words, not BigInt

The 607 words of the generator's state are kept as `Uint32Array` pairs (high word first). `Int31`, `Int31n`, `Intn`, `Float64`, `Perm` and `Shuffle`, which TALA calls, then never make a BigInt. `Int63`, `Uint64` and `Int63n` return `bigint` because their results do not fit a number. `Intn` with a bound over 2^31 - 1 takes the `Int63n` path, as Go does.

Measured on 2026-11-28 (Node 22, Apple M-series, loaded machine, best of three, 3,000,000 draws from seed 1, shown per million):

| Draw | Paired words | BigInt (`BigUint64Array`) | BigInt / words |
| --- | --- | --- | --- |
| `Intn(1000)` | 8 ms | 31 ms | 3.7 |
| `Int63` (a bigint either way) | 30 ms per million | 22 ms per million | 0.75 |

`src/go-rand/source-stress.spec.ts` asserts the `Intn` ratio (above 2) against `src/go-rand/bigint-reference.ts`, a BigInt source kept for that and for a stream check.

## Numbers

`pnpm --filter @mermaid-js/bench tala` prints the package's size, its speed against `layered` on the bench corpus and the share of a layout the adapter's two passes take (`packages/bench/src/layout-tala.ts`). They are reported, not gated: #1480 sets the size cap and the speed ratio from the finished engine (D772).
