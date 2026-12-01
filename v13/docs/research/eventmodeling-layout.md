# Event modeling layout: another engine, or the type's own

#1426, a follow-up Knut asked for on 2026-11-27. Today event modeling is laid out by its own algorithm (`packages/diagram-eventmodeling/src/layout/layout.ts`, `layoutKind: 'custom'`). This note compares that layout with the engines v13 has, and lists what using one would take and which decisions each engine breaks. It is a first pass: the recommendation is for Knut to decide.

## Question

Is the swimlane layout, or another engine, a good fit for event modeling? The options the issue names are an opt-in `layout:` value, a replacement, or no change. Changing the default without a decision is out of scope.

## Method

The fixtures are in `dev-diagrams/layout-tests/eventmodeling/`, one folder per model. Each folder has the event model itself (`0-eventmodeling.mmd`) and the same graph laid out by `layered`, `elk`, `tala`, `compass` and `swimlane`. Open them with `pnpm dev`. Nothing in CI reads this folder.

- The graphs are generated from `eventModelStructure`, so they hold the lanes, boxes and relations, inferred ones included, that the event modeling layout places. Lanes are subgraphs and every relation is a plain edge.
- Six models are copies of existing fixtures (state change, translation, multiple sources, namespaces, fan-out, dense relations). `7-checkout` is new: 22 frames in 9 lanes, two automations and a reset frame, larger than any existing fixture (9 frames at most).
- All 42 render without errors. `5-fan-out` and `6-dense-relations` warn `EVENTMODELING_INVALID_SOURCE`, as their originals do.

## What any engine needs

1. **A way to reach an engine.** Mermaid picks an engine and gives the diagram `ctx.layout` only for `layoutKind: 'graph'` (`packages/mermaid/src/draw-context.ts`, `chooseLayout`). Event modeling is `'custom'`. Either it becomes a graph diagram (DESIGN §12.1), or core lets a custom diagram ask for an engine. Both change the plugin contract and need a decision.
2. **An adapter.** In: `eventModelStructure` as a `LayoutGraph`, with lanes as groups, boxes as nodes sized by the type's metrics, relations as edges. Out: the `LayoutModel` turned into what the renderer draws (lanes, routes, heads, self loops).
3. **Invariants for that layout.** `layout/invariants.ts` checks D521, D659 and D743 on every layout. Each rule an engine breaks is either met by the adapter or left out for that engine by a decision.
4. **A fallback** when the engine cannot lay the diagram out, for example the type's own layout.
5. **Decisions and documentation:** one for item 1 and one per engine offered, with its invariants; the event modeling migration fragment and docs. The default stays, so v12's output does not change.

## Decisions each engine breaks

"Seen" means a fixture shows it; "expected" means it follows from what the engine reads but is not checked yet.

| Decision: rule | Swimlane | Tala |
| --- | --- | --- |
| D522: one lane per band and namespace | Kept; the adapter decides the lanes | Kept |
| Lanes top to bottom in index order | Kept (seen) | **Broken**: groups are placed freely (seen) |
| Boxes' x order follows frame order (invariant) | **Partly broken**: columns follow graph depth, not frame order (seen, checkout) | **Broken**: no time axis (seen) |
| D521: v12's placement (first box at x 250, stagger, top alignment, lane label at (30, y + 30)) | **Broken**: the engine's spacing, a turned lane label (seen) | **Broken** (seen) |
| D521: boxes never overlap | Kept | Kept |
| D521: a relation within a lane runs from right edge to left edge | Mostly kept: orthogonal, some long detours | **Broken**: routes in any direction |
| D659: no two relations share a run | **Broken**: the edges into CartTotals and out of ItemAdded run together (seen) | Expected broken, not checked |
| D659: a relation that skips a box of its lane runs under the row, in its own channel | **Broken**: the engine's channels | **Broken** |
| D659: a self loop hangs under the box's bottom right corner | **Broken**: drawn as a stray arrow on Screen (seen) | **Broken**: TALA's own loop |
| D743: relations leave a side of a box from distinct points | **Broken**: two of ItemAdded's edges leave from one point (seen) | Expected broken, not checked |
| D743: no relation runs through a box other than its two | Kept in the fixtures | Kept in the fixtures |
| D224: `eventmodeling.padding` around the drawing | The adapter can keep it | The adapter can keep it |
| D523: box text, the bold name and the data in mono | Kept if the adapter passes the type's box sizes | Same |

## Other constraints

| | Swimlane | Tala |
| --- | --- | --- |
| Where it is | Core, a lazy engine that any graph diagram may name (D535), MIT | Optional plugin `@mermaid-js/layout-tala`, MPL-2.0 (D818), private until its integration branch merges (D772, D783) |
| Could be the default | Yes, by decision | No: a user installs and registers it; event modeling may not import it |
| Size limit | The type's own | 200 nodes and groups, 200 edges (D790); past that, or on `TALA_FAILED` or `TALA_WORK_LIMIT`, `layered` draws |
| Checkout drawing | 3669 × 2167 | 2226 × 1949 |

Today's layout draws the checkout model at 1833 × 1310. `layered` and `elk` draw it smaller (1354 × 801, 1568 × 802) but, like `compass`, turn lanes into clusters placed by data flow and lose the time axis.

## Conclusions so far

- **Swimlane is the candidate to prototype.** It keeps what makes an event model readable: lanes as bands in order, and roughly time order. It breaks D521's placement and D659's and D743's routing rules. Frame order can be fixed in the adapter by giving the engine the columns; the routing rules need changes to swimlane or a decision to relax them.
- **Tala is at most a later opt-in.** It loses lane order and time order, which no adapter fixes, and it can never be the default. The one path that keeps an event model readable is to place and pin every box as today and let TALA route only. TALA's standalone router (`RouteEdges`) was not ported (D783), so with every node pinned the whole pipeline still runs; that needs a prototype first.
- **`layered`, `elk` and `compass`** are not candidates: none keeps lanes as bands or time left to right.

## Open

- Run the event modeling invariants on every engine's layout, to settle the "expected" rows (D659's shared runs and D743's distinct points for Tala).
- Try swimlane with the frame order given, for example invisible `~~~` edges between consecutive frames, and measure what remains broken.
- Prototype Tala with every box pinned.
- Decide item 1 of [What any engine needs](#what-any-engine-needs) before any adapter is written.
