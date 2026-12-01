# Event modeling layout: another engine, or the type's own

#1426, a follow-up Knut asked for on 2026-11-27. Today event modeling is laid out by its own algorithm (`packages/diagram-eventmodeling/src/layout/layout.ts`, `layoutKind: 'custom'`). This note compares that layout with the engines v13 has, and lists what using one would take and which decisions each engine breaks. It ends with a prototype of `layout: swimlane` and the decisions it calls for, which are for Knut.

## Question

Is the swimlane layout, or another engine, a good fit for event modeling? The options the issue names are an opt-in `layout:` value, a replacement, or no change. Changing the default without a decision is out of scope.

## Method

The fixtures are in `dev-diagrams/layout-tests/eventmodeling/`, one folder per model. Open them with `pnpm dev`. Nothing in CI reads this folder. Each folder has:

- `0-eventmodeling.mmd`: the event model, with the type's own layout;
- `1-layered` to `5-swimlane`: the same graph as a flowchart (`5-swimlane` as `swimlane-beta`), laid out by that engine and drawn by flowchart's renderer;
- `6-eventmodeling-swimlane.mmd`: the event model of `0-…` with only `config: layout: swimlane` added, drawn by the [prototype](#prototype-results).

The graphs in `1-…` to `5-…` are generated from `eventModelStructure`, so they hold the lanes, boxes and relations, inferred ones included, that the event modeling layout places. Lanes are subgraphs and every relation is a plain edge. Six models are copies of existing fixtures (state change, translation, multiple sources, namespaces, fan-out, dense relations). `7-checkout` is new: 22 frames in 9 lanes, two automations and a reset frame, larger than any existing fixture (9 frames at most). Every file renders without errors; `5-fan-out` and `6-dense-relations` warn `EVENTMODELING_INVALID_SOURCE`, as their originals do.

## What any engine needs

1. **A way to reach an engine.** Mermaid picks an engine and gives the diagram `ctx.layout` only for `layoutKind: 'graph'` (`packages/mermaid/src/draw-context.ts`, `chooseLayout`). Event modeling is `'custom'`. Either it becomes a graph diagram (DESIGN §12.1), or core lets a custom diagram ask for an engine, or the diagram imports the engine itself (as the prototype does). Each needs a decision.
2. **An adapter.** In: `eventModelStructure` as a `LayoutGraph`, with lanes as groups, boxes as nodes sized by the type's metrics, relations as edges. Out: the `LayoutModel` turned into what the renderer draws (lanes, routes, heads, self loops).
3. **Invariants for that layout.** `layout/invariants.ts` checks D521, D659 and D743 on every layout. Each rule an engine breaks is either met by the adapter or left out for that engine by a decision.
4. **A fallback** when the engine cannot lay the diagram out, for example the type's own layout.
5. **Decisions and documentation:** one for item 1 and one per engine offered, with its invariants; the event modeling migration fragment and docs. The default stays, so v12's output does not change.

## Decisions each engine breaks

"Seen" means a fixture shows it; "expected" means it follows from what the engine reads but is not checked. The swimlane graph column is `5-swimlane.mmd` (flowchart's `swimlane-beta`); the prototype column is `layout: swimlane` through the event modeling adapter, with counts from the invariants over 74 diagrams ([Prototype results](#prototype-results)).

| Decision: rule | Swimlane graph | Swimlane prototype | Tala |
| --- | --- | --- | --- |
| D522: one lane per band and namespace | Kept | Kept | Kept |
| Lanes top to bottom in index order | Kept (seen) | Kept (0 of 74) | **Broken**: groups are placed freely (seen) |
| Boxes' x order follows frame order (invariant) | **Partly broken**: columns follow graph depth (seen, checkout) | Kept: one layer per frame (0 of 74) | **Broken**: no time axis (seen) |
| D521: v12's placement (first box at x 250, stagger, top alignment) | **Broken**: the engine's spacing (seen) | **Broken**: one column per frame, no stagger, boxes centred in their lane | **Broken** (seen) |
| D521: lane label at (30, y + 30) | **Broken**: turned label (seen) | Kept, relative to the lane | **Broken** |
| D521: boxes never overlap | Kept | Kept (0 of 74) | Kept |
| Each box inside its lane (invariant) | Kept | **Broken in 3 of 74**: the tallest boxes (`layout-long-text`) | Kept |
| D659: no two relations share a run | **Broken**: the edges into CartTotals run together (seen) | **Broken in 1 of 74** | Expected broken, not checked |
| D659: a relation that skips a box of its lane runs under the row, in its own channel | **Broken**: the engine's channels | **Broken**: the engine's channels (not an invariant) | **Broken** |
| D659: a self loop hangs under the box's bottom right corner, legs twice the head | **Broken**: a stray arrow on Screen (seen) | **Broken**: the engine's loop on top of the box, legs too short (6 loops) | **Broken**: TALA's own loop |
| D743: relations leave a side of a box from distinct points | **Broken**: two of ItemAdded's edges leave from one point (seen) | Kept (0 of 74) | Expected broken, not checked |
| D743: no relation runs through a box other than its two | Kept in the fixtures | **Broken in 1 of 74** (a v12 spec string) | Kept in the fixtures |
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

With the layers fixed, swimlane's placement is close to the type's own (a column per frame, lanes as bands). What it adds is its router: orthogonal routes, hops at crossings, ends spread over a box's sides.

## Prototype results

Built on `explore/1426-eventmodeling-layout` (commit `d5ce1dbd23`), not for merge.

| Step | Where | What was built |
| --- | --- | --- |
| P1 | `packages/core/src/layout/swimlane/` | `phase2.fixed.ts`: each node in the layer the caller gives, a node without one past its predecessors. The subpath exports `swimlaneInLayers(graph, layers, ctx)`. `LayoutGraph` and the default path are unchanged (the 962 existing swimlane tests pass); `phase2.fixed.spec.ts` covers it. |
| P2 | `packages/diagram-eventmodeling/src/layout/swimlane.ts` | With `layout: swimlane`, the boxes the type's layout has sized and the lanes go to the engine, each box in its frame's layer; the `LayoutModel` comes back as an `EventModelLayout`, so the renderer is unchanged. The type stays `layoutKind: 'custom'` and imports the engine statically. |
| P3 | `packages/conformance/src/eventmodeling/swimlane-prototype.spec.ts` | The layout invariants on `layout: swimlane` over the 74 diagrams of the corpus (e2e fixtures and v12 spec strings), with the table measurer, pinned rule by rule. |

**Invariants.** 68 of 74 diagrams pass every invariant. The 6 that do not break these rules:

| Rule | Violations |
| --- | --- |
| A self loop's legs are at least twice the head long (D659) | 6 |
| Each box lies inside its lane | 3 |
| No two relations share a run (D659) | 1 |
| No relation runs through a box other than its two (D743) | 1 |

No two relations leave a box from the same point (D743, counted apart from the invariants). Frame order, lane order, overlaps, ends on their boxes and bounds hold everywhere. The swimlane graph fixtures had suggested shared leave points; they come from flowchart's drawing, not from the engine's routes.

**Size.** Against the type's own layout, over the same 74 diagrams: the median drawing is 1.30 times as wide and 1.34 times as tall, the widest 2.59 times. The checkout model is 4346 × 1855 where today's layout draws 1833 × 1310: one column per frame, where today's stagger lets boxes of different lanes share x.

**Bundle.** The engine bundles to about 144 KB minified, 53 KB gzipped, on its own. A static import adds up to that to the event modeling chunk of every render (R-PERF-8); part of it is core layout code the chunk may already hold.

**Reading.** The dense-relations model reads better than with today's layout: no diagonal crosses a box, and the routes are orthogonal. In the checkout model some long routes run around the drawing, and the self loop sits on top of its box.

## Decisions for Knut

1. **How event modeling reaches the engine.** (a) Import it statically, as the prototype does: no contract change, up to 53 KB gzipped more for every event model render (R-PERF-8). (b) Make event modeling a graph diagram, so the registry loads the engine lazily (DESIGN §12.1): the layout returns a `LayoutModel` and the renderer changes. (c) Let a custom diagram ask the registry for an engine: a change to core's and `mermaid`'s plugin contract.
2. **Fixed layers in core's swimlane engine.** (a) An argument of an internal export, as in P1: only callers that know it use it. (b) A field of `LayoutNode` (a rank), a `LayoutGraph` contract change that flowchart's `swimlane-beta` could use too.
3. **Which D659 and D743 rules hold for `layout: swimlane`.** The adapter can draw the type's own self loop (D659) in place of the engine's, which would clear 6 of the 11 violations. Shared runs and relations through a box (1 diagram each) need the engine's router, or a decision to accept them. Relations that skip a box of their lane would route the engine's way, not under the row.
4. **Width.** One column per frame makes drawings about a third wider, up to 2.6 times. Letting frames of different lanes share a column, as today's stagger does, needs more engine work. Is the width acceptable for an opt-in?
5. **Opt-in only.** v13 ignores `layout` on an event model today (`chooseLayout` returns early for a custom layout; v12 not checked), so `layout: swimlane` would be a new meaning for an existing key, and the default stays.

The 3 boxes outside their lane are an adapter fault to find (the tallest boxes, in `layout-long-text`), not a decision.

## Conclusions so far

- **Swimlane with fixed layers fits event modeling.** It keeps lanes as bands in order and frames in time order, and passes the invariants on 68 of 74 diagrams. What it changes is placement (D521's stagger) and routing (D659's channels and loop). It needs the decisions above before it is built for real.
- **Tala is at most a later opt-in.** It loses lane order and time order, which no adapter fixes, and it can never be the default. The one path that keeps an event model readable is to place and pin every box as today and let TALA route only. TALA's standalone router (`RouteEdges`) was not ported (D783), so with every node pinned the whole pipeline still runs; that needs a prototype first.
- **`layered`, `elk` and `compass`** are not candidates: none keeps lanes as bands or time left to right.

## Open

- The [decisions for Knut](#decisions-for-knut).
- Find why the tallest boxes fall outside their lane, and draw the type's self loop in the adapter.
- Run the invariants on Tala's layouts, to settle its "expected" rows.
- Prototype Tala with every box pinned, if Tala stays of interest.
