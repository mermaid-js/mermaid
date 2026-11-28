<!-- cspell:ignore Frexp Hypot Intn Ldexp Modf Trunc graphjson labelgeom nodeshape placementcost graphbounds layoutgraph typedpool xsort talalayout nosched iota omitempty -->

# @mermaid-js/layout-tala

A TypeScript port of D2's TALA layout engine (epic #1463, D770), as a Mermaid layout plugin: `layout: tala`. The spec is [v13/docs/research/layout-tala.md](../../v13/docs/research/layout-tala.md). The package is private until the final merge (D770, D772) and has no licence file yet.

TALA paths below are relative to `d2/d2layouts/d2talalayout` at d2 commit `411e9ce52`.

## State

The walking skeleton (#1466) is in: the plugin, the adapter, TALA's layout graph with its clone, and the pipeline frame with all 37 stages listed. **No stage is ported yet.** Until every stage is, a render is laid out by a stand-in (`src/engine/skeleton.ts`): rows and columns by direction, straight routes. It is valid (it passes v13's layout invariants) and it is not TALA's layout. See [How a render runs](#how-a-render-runs).

## Use

```ts
import talaLayouts from '@mermaid-js/layout-tala';
mermaid.registerLayoutLoaders(talaLayouts);
```

Discovery finds the package through its `mermaid` manifest in `package.json`, as it finds `@mermaid-js/layout-elk`. The engine loads when a diagram first names `layout: tala`. Core is unchanged without the package.

| Config | Meaning |
| --- | --- |
| `tala.seeds` | The seeds, a list of 1 to 16 distinct integers. Without the key: 1, 2, 3. |

| Warning | When |
| --- | --- |
| `TALA_SEEDS_INVALID` | `tala.seeds` is empty, has more than 16 distinct seeds or more than 64 entries, or holds a value that is not an integer. The default seeds are used. |
| `TALA_WORK_LIMIT` | A run used more work than TALA's budget. The diagram is laid out by `layered`. |
| `TALA_FAILED` | TALA found one of its invariants broken (a drawing wider than 30,000, for example). `layered` lays the diagram out. |
| `TALA_INPUT` | The graph is beyond TALA's limits (10,000 nodes, 50,000 edges) or is not a graph (a group inside itself). `layered` lays the diagram out. |

Pins (`LayoutNode.pin`) reach TALA's graph as `FixedTopLeft`. The loader does not declare `supports: ['pin']` yet and there is no `tala.pins` key: both come with #1482, when the engine honours pins.

## Folders

One folder for each TALA `internal/` package and each D2 `lib/` package the engine uses, with the same name. A folder exists once something in it is ported.

| Folder | Ports | State |
| --- | --- | --- |
| `go-rand/` | Go `math/rand` v1 (`rand.go`, `rng.go` of Go 1.27.4) | done (#1465) |
| `go-math/` | Go's pure-Go `math`: `Hypot`, `Pow`, `Atan2`, `Sin`, `Cos` and what they call | done (#1465) |
| `geo/` | d2 `lib/geo`: point, box, orientation, route | what the frame needs |
| `label/` | d2 `lib/label`: the positions | what the frame needs |
| `limits/` | `internal/limits`: the work guard and TALA's ceilings | `work.go`; `optimization.go` and `arithmetic.go` with the first stage that needs them |
| `invariant/` | `internal/invariant` | done |
| `nodeshape/` | `internal/nodeshape`: the shape kinds | kinds only; ports and label policy with #1478 |
| `layoutgraph/` | `internal/layoutgraph`: graph, node, edge, cluster, sequence, tree, hierarchy, `Clone` | records and clone; geometry and transactions with the stages |
| `grouping/` | `internal/grouping` | `ResetClusters` only (#1467) |
| `engine/` | `internal/engine`: the pipeline | frame; one file for each stage in `engine/stages/` |
| `adapter/` | nothing: the Mermaid adapter, in place of TALA's root package | in pass, out pass, seeds, engine |

Still to come, each with the ticket that ports it: `graphbounds`, `proximity`, `trees`, `hierarchy`, `placement`, `placementcost`, `packing`, `loops`, `routing`, `labeling`, `labelgeom`, `quality`, `typedpool` (as per-run scratch, never module state), and d2's `lib/shape` and `lib/xsort`.

`graphjson` is not in this package. It is test-only and lives in `packages/conformance/src/tala/graphjson/`.

### Dependency direction

`src/package-boundaries.spec.ts` is the port of TALA's `TestInternalPackageDependencies`. It holds one table: for each folder, the folders it may import, which are the ones its Go package imports. A folder without a row fails the spec, so a new folder is a deliberate change to the table.

- `go-rand/` and `go-math/` are Go's runtime. Every folder may import them and they import nothing.
- Only `adapter/` and the entry files (`index.ts`, `plugin.ts`) import `@mermaid-js/core`. The engine works on TALA's records only.
- Nothing below `engine/` imports `engine/` or `adapter/`.

## How a render runs

```
LayoutGraph -> adapter/in.ts -> TALA graph -> layoutgraph/clone.ts, once for each seed
                                              -> engine/layout.ts -> engine/pipeline.ts (37 stages)
                                           -> adapter/seeds.ts keeps the best result
            <- adapter/out.ts <- the graph of the seed that won
```

- **One pass in** (`adapter/in.ts`). String ids end here: node `i` is `i + 1`, group `j` is `nodes.length + j + 1`, edge `k` is `k + 1`. Sizes are rounded up to whole numbers, as TALA's are. A group is a container whose label is its title. An edge with its arrow at the source only is turned round (`ReversedForLayout`), as D2's adapter does.
- **One clone for each seed** (`layoutgraph/clone.ts`), a direct copy. Nothing on this path serializes: `adapter/adapter.spec.ts` fails on a `JSON.stringify`, `JSON.parse` or `structuredClone`.
- **One pass out** (`adapter/out.ts`). It reads the dense ids back through the same arrays.
- **Seeds run one after another** (`adapter/seeds.ts`, from `layout.go` and `result.go`): the lowest penalty wins, then the smallest area, and on an exact tie the later seed. Scoring (`quality`) comes with #1479. Until then every result has penalty 0.

### The stand-in

A stage that is not ported passes through: the pipeline leaves the graph as it is. While any stage passes through, `engine/layout.ts` calls `completeSkeleton` after the pipeline, which places every node and routes every edge. When the last stage is ported, `isFullyPorted` turns true, the stand-in is no longer called, and #1479 deletes `engine/skeleton.ts`.

So a stage ticket does not change what `layout: tala` draws. Its stage is checked alone against the oracle (below), and the picture changes once, at #1479.

Three parts of the out pass are provisional in the same way, until #1478 ports TALA's label geometry: the points of a group's title, an edge's label and its end labels.

## Porting a stage

1. Port the Go package into its folder. Each file starts with a comment naming the TALA file it comes from.
2. Put the stage's function in `src/engine/stages/<stage>.ts`, in place of `undefined`. That file's header names the Go method and what it calls. Change nothing else in `engine/`: `stages.ts` imports every stage file and is the same for every ticket, so two tickets never edit one list.
3. Run `pnpm vitest run --maxWorkers=4 packages/conformance/src/tala`. `stages.spec.ts` picks the stage up by itself and runs it on each of the four snapshot cases: the oracle's state before the stage in, the oracle's state after it compared. See [the conformance README](../conformance/src/tala/README.md#the-stage-harness).
4. If your folder is new, add its row to `src/package-boundaries.spec.ts`.

`AlignAxes`, `BinPack` and `EdgeRouting` run more than once. Each has one file.

## Conventions

These hold for every ported file. They are what #1466 settled (D775).

- **Names.** Go's names in camelCase. A method `(n *Node) AddNear(o)` is a function `addNear(node, o)` in the file named after its Go file. Where a method and a function of another folder share a name, the method takes its receiver's name (`setNodeNumColumns` beside `nodeshape`'s `setNumColumns`): two exports of one name fail the structural audit. Records are plain objects made by `newGraph`, `newNode`, `newEdge`. Fields Go leaves unexported are plain fields: outside their folder, write them only where Go has an exported function for it.
- **nil.** Go's `nil` is `undefined`. The root container, Go's `nil` node, is the map key `undefined` and the id 0.
- **Maps and sets.** `map[*Node]T` is `Map<Node, T>`, keyed by the object. A JavaScript map iterates in insertion order, which is one of the orders Go allows. Where Go sorts before it iterates, sort.
- **Pointers.** A `*geo.Point` is a mutable `{ x, y }`. Share the object where Go shares the pointer, and copy where Go calls `Copy`.
- **Ids.** `EntityId` is a `number` when it is a safe integer and a `bigint` otherwise (`layoutgraph/id.ts`). The adapter's ids are small numbers. Vessel ids come from `Int63` and are beyond 2^53: make them with `entityId(random.int63())`. Compare with `===`, order with `compareEntityIds`.
- **Errors.** Go returns errors, the port throws them. `invariant.ErrViolation` is `InvariantError`. A work limit is `WorkLimitError`. A rejection that Go tests with `errors.Is` to choose a branch (`ErrInvalidCandidate`) stays a return value.
- **Context.** A Go function that takes `ctx context.Context` takes a `RunContext` first (`layoutgraph/run-context.ts`). It holds the run's transaction work guard, which Go keeps in its context. There is no cancellation: a run stops only when a work guard's limit is passed.
- **Work.** `new WorkGuard(location, limit)`, then `step()` and `add(n)`, as in Go. Keep every charge: the limits are TALA's way to stop a run, and the fallback to `layered` depends on them.
- **Arithmetic.** Plain IEEE 754 in Go's order of operations, never fused (D774). `Hypot`, `Pow`, `Atan2`, `Sin`, `Cos`, `Mod`, `Round` and the functions they call come from `go-math/`, not `Math`. `Sqrt`, `Floor`, `Ceil`, `Trunc`, `Abs`, `Min` and `Max` are exact, so they are `Math.*`.
- **No module state.** A generator, a guard and any scratch storage belong to the run. Go's pools (`typedpool`, `sync.Pool`) become fields of the pipeline, the graph or the `RunContext`.
- **Readability limits hold.** Long Go functions are split. The goldens check each split.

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
