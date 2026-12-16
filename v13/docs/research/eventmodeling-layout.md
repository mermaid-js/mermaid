# Event modeling layout: another engine, or the type's own

<!-- cspell:ignore pebr -->

#1426, a follow-up Knut asked for on 2026-11-27. Today event modeling is laid out by its own algorithm (`packages/diagram-eventmodeling/src/layout/layout.ts`, `layoutKind: 'custom'`). This note compares that layout with the engines v13 has, and lists what using one would take and which decisions each engine breaks. It ends with a prototype of `layout: swimlane` and the decisions it calls for, which are for Knut.

## Question

Is the swimlane layout, or another engine, a good fit for event modeling? The options the issue names are an opt-in `layout:` value, a replacement, or no change. Changing the default without a decision is out of scope.

## Method

The fixtures are in `dev-diagrams/layout-tests/eventmodeling/`, one folder per model. Open them with `pnpm dev`. Nothing in CI reads this folder. Each folder has:

- `0-eventmodeling.mmd`: the event model, with the type's own layout;
- `1-eventmodeling-swimlane.mmd`: the same event model with only `config: layout: swimlane` added, drawn by the [prototype](#prototype-results).

The engine comparison used five more files per folder, since removed: the same graph as a flowchart, laid out by `layered`, `elk`, `tala`, `compass` and `swimlane` (as `swimlane-beta`) and drawn by flowchart's renderer. They are in commit `2ddd33b6d0` (`1-layered.mmd` to `5-swimlane.mmd`). The graphs were generated from `eventModelStructure`, so they held the lanes, boxes and relations, inferred ones included, that the event modeling layout places. Lanes were subgraphs and every relation a plain edge.

Six models are copies of existing fixtures (state change, translation, multiple sources, namespaces, fan-out, dense relations). `7-checkout` is new: 22 frames in 9 lanes, two automations and a reset frame, larger than any existing fixture (9 frames at most). Every file renders without errors; `5-fan-out` and `6-dense-relations` warn `EVENTMODELING_INVALID_SOURCE`, as their originals do.

## What any engine needs

1. **A way to reach an engine.** Mermaid picks an engine and gives the diagram `ctx.layout` only for `layoutKind: 'graph'` (`packages/mermaid/src/draw-context.ts`, `chooseLayout`). Event modeling is `'custom'`. Either it becomes a graph diagram (DESIGN §12.1), or core lets a custom diagram ask for an engine, or the diagram imports the engine itself (as the prototype does). Each needs a decision.
2. **An adapter.** In: `eventModelStructure` as a `LayoutGraph`, with lanes as groups, boxes as nodes sized by the type's metrics, relations as edges. Out: the `LayoutModel` turned into what the renderer draws (lanes, routes, heads, self loops).
3. **Invariants for that layout.** `layout/invariants.ts` checks D521, D659 and D743 on every layout. Each rule an engine breaks is either met by the adapter or left out for that engine by a decision.
4. **A fallback** when the engine cannot lay the diagram out, for example the type's own layout.
5. **Decisions and documentation:** one for item 1 and one per engine offered, with its invariants; the event modeling migration fragment and docs. The default stays, so v12's output does not change.

## Decisions each engine breaks

"Seen" means a fixture shows it; "expected" means it follows from what the engine reads but is not checked. The swimlane graph column is the removed `5-swimlane.mmd` (flowchart's `swimlane-beta`); the prototype column is `layout: swimlane` through the event modeling adapter, with counts from the invariants over 74 diagrams ([Prototype results](#prototype-results)).

| Decision: rule | Swimlane graph | Swimlane prototype | Tala |
| --- | --- | --- | --- |
| D522: one lane per band and namespace | Kept | Kept | Kept |
| Lanes top to bottom in index order | Kept (seen) | Kept (0 of 74) | **Broken**: groups are placed freely (seen) |
| Boxes' x order follows frame order (invariant: strictly increasing x) | **Partly broken**: columns follow graph depth (seen, checkout) | **Broken in 67 of 74** as the invariant reads it: frames of different lanes share a column. Time never runs backwards. | **Broken**: no time axis (seen) |
| D521: v12's placement (first box at x 250, stagger, top alignment) | **Broken**: the engine's spacing (seen) | **Broken**: packed columns, boxes centred in their lane | **Broken** (seen) |
| D521: lane label at (30, y + 30) | **Broken**: turned label (seen) | **Broken**: turned, in the engine's title band, as in the graph | **Broken** |
| D521: boxes never overlap | Kept | Kept (0 of 74) | Kept |
| Each box inside its lane (invariant) | Kept | **Broken in 3 of 74**: the tallest boxes (`layout-long-text`) | Kept |
| D659: no two relations share a run | **Broken**: the edges into CartTotals run together (seen) | **Broken in 1 of 74** | Expected broken, not checked |
| D659: a relation that skips a box of its lane runs under the row, in its own channel | **Broken**: the engine's channels | **Broken**: the engine's channels (not an invariant) | **Broken** |
| D659: a self loop hangs under the box's bottom right corner, legs twice the head | **Broken**: a stray arrow on Screen (seen) | **Broken**: the engine's loop on top of the box, legs too short (6 loops) | **Broken**: TALA's own loop |
| D743: relations leave a side of a box from distinct points | **Broken**: two of ItemAdded's edges leave from one point (seen) | Kept (0 of 74) | Expected broken, not checked |
| D743: no relation runs through a box other than its two | Kept in the fixtures | Kept (0 of 74) | Kept in the fixtures |
| Each relation starts and ends on its boxes' edges (invariant) | Kept | **Broken in 1 of 74**, one end each | Kept |
| D224: `eventmodeling.padding` around the drawing | The adapter can keep it | Kept | The adapter can keep it |
| D523: box text, the bold name and the data in mono | Kept if the adapter passes the box sizes | Kept: the type's own sizes and text | Same |

## Other constraints

| | Swimlane | Tala |
| --- | --- | --- |
| Where it is | Core, a lazy engine that any graph diagram may name (D535), MIT | Optional plugin `@mermaid-js/layout-tala`, MPL-2.0 (D818), private until its integration branch merges (D772, D783) |
| Could be the default | Yes, by decision | No: a user installs and registers it; event modeling may not import it |
| Size limit | The type's own | 200 nodes and groups, 200 edges (D790); past that, or on `TALA_FAILED` or `TALA_WORK_LIMIT`, `layered` draws |
| Checkout drawing (graph) | 3669 × 2167 | 2226 × 1949 |

Today's layout draws the checkout model at 1833 × 1310. `layered` and `elk` draw it smaller (1354 × 801, 1568 × 802) but, like `compass`, turn lanes into clusters placed by data flow and lose the time axis.

## Swimlane: frame order

The adapter cannot give swimlane the frame order with what `LayoutGraph` holds. The engine has to change.

- **Invisible edges do not order the frames.** Chaining consecutive frames with `~~~` (an invisible edge, which the engine ranks and routes like any other) barely moves the columns: the checkout model is 3659 wide with the chain and 3669 without. In `5-fan-out`, CartItems (frame 3) still shares a column with OtherUI (frame 2), and seven boxes take 2003 px where today's layout takes 872. The reason is in `packages/core/src/layout/swimlane/pipeline.ts`: layering ignores edges between lanes by default (`ignoreCrossLaneEdges: true`, v12's behaviour, D532), and in an event model nearly every relation is between lanes.
- **The tuning alone orders them, badly.** With `swimlane: { ignoreCrossLaneEdges: false, optimizeRanksByCrossings: false }` and the chain, every frame gets its own column in order, but the invisible edges take dummy nodes and routing corridors: `5-fan-out` is 3711 wide and the checkout model 12147, with routes around the whole drawing.
- **Nothing in `LayoutGraph` carries an order.** `LayoutNode` has no rank, and swimlane uses neither `minLen` nor `pin`.
- **What works:** a fixed layer per node, used by phase 2 (layering) in place of the computed one. For an event model the frame index is always a valid layer: every relation goes from an earlier frame to a later one, or to itself.

With the layers fixed, swimlane's placement is close to the type's own (columns in time order, lanes as bands). What it adds is its router: orthogonal routes, hops at crossings, ends spread over a box's sides.

## Prototype results

Built on `explore/1426-eventmodeling-layout`, not for merge.

| Step | Where | What was built |
| --- | --- | --- |
| P1 | `packages/core/src/layout/swimlane/` | `phase2.fixed.ts`: each node in the layer the caller gives, a node without one past its predecessors. The subpath exports `swimlaneInLayers(graph, layers, ctx)`. `LayoutGraph` and the default path are unchanged (the 962 existing swimlane tests pass); `phase2.fixed.spec.ts` covers it. |
| P2 | `packages/diagram-eventmodeling/src/layout/swimlane.ts` | With `layout: swimlane`, the boxes the type's layout has sized and the lanes go to the engine; the `LayoutModel` comes back as an `EventModelLayout`, so the renderer is unchanged apart from turned lane labels. The type stays `layoutKind: 'custom'` and imports the engine statically. |
| P3 | `packages/conformance/src/eventmodeling/swimlane-prototype.spec.ts` | The layout invariants on `layout: swimlane` over the 74 diagrams of the corpus (e2e fixtures and v12 spec strings), with the table measurer, pinned rule by rule. |

**Layers.** The adapter packs the frames (`frameLayers`): each goes to the earliest layer that is not before the previous frame's and is free in its own lane. Frames of different lanes share a column, as the engine's own lane-aware layering lets an edge between lanes stay in one column, so in the state change model CartScreen, AddItem and ItemAdded stack, as they did in the swimlane graph. Time never runs backwards, and a lane never holds two boxes in one column. The first prototype gave every frame a column of its own; the table below compares the two.

**Lane labels** are turned −90° and centred in the title band the engine reserves at each lane's left edge (D536), as flowchart's swimlane draws them.

The turn is a `transform`, which the type's render properties ban (`render.spec.ts`, spec #527). The spec allows exactly `rotate(-90,x,y)` on a lane's `<text>`, and only when the config says `layout: swimlane`; every other transform still fails.

**Lane colours** come from the theme's palette, one slot per lane in order (`paletteSlots`: fill from `bkgColorArray`, stroke from `borderColorArray`, `data-color-id` on the lane), as flowchart's swimlane colours its lanes. A theme without a palette keeps the type's lane colours. The palette is read only for `layout: swimlane`, so the type's own drawing does not change.

**Invariants and size** over the 74 diagrams, against the type's own layout:

| | One column per frame | Packed (now) |
| --- | --- | --- |
| Diagrams breaking an invariant | 6 | 67 |
| Box k + 1 right of box k (strictly increasing x) | 0 | 170 |
| A self loop's legs at least twice the head long (D659) | 6 | 6 |
| Each box inside its lane | 3 | 3 |
| No two relations share a run (D659) | 1 | 1 |
| No relation through a box other than its two (D743) | 1 | 0 |
| Each relation starts and ends on its boxes' edges | 0 | 1 each |
| Width, median and widest | 1.30, 2.59 | **0.52**, 1.41 |
| Height, median and widest | 1.34, 2.39 | 1.34, 2.39 |
| Checkout model (today 1833 × 1310) | 4346 × 1855 | 1461 × 1841 |

Packed, 7 of the 74 diagrams pass every invariant, 62 break only the strictly increasing x, which stacking breaks by design, and 5 break other rules as well ([decision 4](#decisions-for-knut)). No two relations leave a box from the same point in either (D743, counted apart from the invariants). Lane order, overlaps and bounds hold everywhere. The swimlane graph fixtures had suggested shared leave points; they come from flowchart's drawing, not from the engine's routes.

**Bundle.** The engine bundles to about 144 KB minified, 53 KB gzipped, on its own. A static import adds up to that to the event modeling chunk of every render (R-PERF-8); part of it is core layout code the chunk may already hold.

**Reading.** The state change and dense-relations models read better than with today's layout: no diagonal crosses a box, the routes are orthogonal, and the drawing is about half as wide. In the checkout model the relation from RemoveItem to ItemRemoved, two boxes stacked in one column, runs up and around the whole left side of the drawing, and the self loop sits on top of its box.

## Engine faults found

Packed columns put boxes of neighbouring lanes in one column, which core's swimlane engine routes poorly in places. Flowchart's `swimlane-beta` reaches the same shapes, since the engine's own layering also stacks boxes of different lanes. Each fault below was traced to one step of the engine with the checkout model.

| Fault | Step | State |
| --- | --- | --- |
| A route runs through its own target (fan-out: ItemAdded to CartItems, the box above it) | The crossing cleanup (`resolveRenderedOrthogonalCrossings`) took a candidate through the edge's own boxes, which its obstacle check left out | Fixed: a candidate may end on its own boxes but not enter them (`ownBoxes.spec.ts`). No fixture changes. |
| A route runs through another box (checkout: ItemRemoved to CartTotals through RemoveItem) | Phase 3 of the router spreads the segments of a pipe over parallel tracks without looking at boxes, and moved a leg 20 px into one the search had passed | Fixed: a track that would meet a box takes the other side of the pipe, or the pipe (`trackClearance.spec.ts`). Two nightly swimlane stress fixtures change: `random-edges-across-lanes` (3 segments through a node to 0) and `parallel-edges`. |
| A route runs along its own box's border (checkout: PaymentRobot to ChargeCard) | Phase 3 moves the leg next to a port onto the port's face line, so the stub between them is gone and the leg runs 75 px along the face | Open. The same happens in the flowchart fixture `pebr-2-edge-intrudes-lane-label` (66 px along Dep1.Proc2), and #636's regression test and `routeTouches.spec.ts` pin its routes. Keeping the stub there changes how the pipe's other tracks spread, and the twin edges between Dep1.Proc2 and Dep2.Proc2 then cross. A fix has to reserve the stub's track before the others spread. |
| A route goes round the whole drawing (checkout: RemoveItem to ItemRemoved, stacked in one column) | The crossing cleanup replaces the route (by then a U of about 720 px, out of RemoveItem's left side and into ItemRemoved's) with a loop about five times as long, because the loop crosses fewer edges; it ranks crossings before bends and length, and nothing bounds the length of a replacement | Open. A bound of three times the route's length breaks `terminalGeometry.spec.ts` for the flowchart fixture `8-query-process-2`, whose pinned routes need replacements many times as long (686 px offered 2,300 to 3,400). A bound only for straight routes misses this case. A fix has to weigh length against crossings rather than cap it. |

## Decisions for Knut

Answered by [D949](../decisions/D949.md) (2026-12-16, #9358): the swimlane layout is the default, imported statically (1a); D659 and D743 hold for `layout: staggered`, the type's own layout (3); frames are packed (4); and the default changes (5). Decision 2 is as built: the internal export of P1.

1. **How event modeling reaches the engine.** (a) Import it statically, as the prototype does: no contract change, up to 53 KB gzipped more for every event model render (R-PERF-8). (b) Make event modeling a graph diagram, so the registry loads the engine lazily (DESIGN §12.1): the layout returns a `LayoutModel` and the renderer changes. (c) Let a custom diagram ask the registry for an engine: a change to core's and `mermaid`'s plugin contract.
2. **Fixed layers in core's swimlane engine.** (a) An argument of an internal export, as in P1: only callers that know it use it. (b) A field of `LayoutNode` (a rank), a `LayoutGraph` contract change that flowchart's `swimlane-beta` could use too.
3. **Which D659 and D743 rules hold for `layout: swimlane`.** The adapter can draw the type's own self loop (D659) in place of the engine's, which would clear 6 violations. The shared run and the two route ends off their boxes need the engine's router, or a decision to accept them. Relations that skip a box of their lane would route the engine's way, not under the row.
4. **What frame order means.** Packed, frames of different lanes share a column, as swimlane does for a graph: the drawing is about half as wide as today's, and time never runs backwards. The invariant asks for strictly increasing x, which packing breaks in 67 of 74 diagrams. Either the rule becomes "never backwards" for `layout: swimlane`, or every frame keeps its own column, at about a third more width than today's layout (up to 2.6 times).
5. **Opt-in only.** v13 ignores `layout` on an event model today (`chooseLayout` returns early for a custom layout; v12 not checked), so `layout: swimlane` would be a new meaning for an existing key, and the default stays.

The 3 boxes outside their lane are an adapter fault to find (the tallest boxes, in `layout-long-text`), not a decision.

## Conclusions so far

- **Swimlane with fixed layers fits event modeling.** It keeps lanes as bands in order and time running left to right. Packed, the drawings are about half as wide as today's, and 69 of 74 diagrams break no invariant but the strict x order that packing gives up. What it changes is placement (D521's stagger) and routing (D659's channels and loop). It needs the decisions above before it is built for real.
- **Tala is at most a later opt-in.** It loses lane order and time order, which no adapter fixes, and it can never be the default. The one path that keeps an event model readable is to place and pin every box as today and let TALA route only. TALA's standalone router (`RouteEdges`) was not ported (D783), so with every node pinned the whole pipeline still runs; that needs a prototype first.
- **`layered`, `elk` and `compass`** are not candidates: none keeps lanes as bands or time left to right.

## Open

- The [decisions for Knut](#decisions-for-knut).
- Find why the tallest boxes fall outside their lane, and draw the type's self loop in the adapter.
- The [engine faults](#engine-faults-found) still open: the stub phase 3 removes (PaymentRobot to ChargeCard), and the crossing cleanup's long replacement routes (RemoveItem to ItemRemoved); and why one relation's ends are off its boxes.
- Run the invariants on Tala's layouts, to settle its "expected" rows.
- Prototype Tala with every box pinned, if Tala stays of interest.
