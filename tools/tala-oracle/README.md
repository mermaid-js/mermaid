# tala-oracle

<!-- cspell:ignore talalayout testdata graphjson ovg nosched wasm fmahash FMADD Rosetta autolayout gcflags GOTOOLCHAIN Hypot taloracle Trunc -->

A Go program, run by hand, that runs D2's layout engine TALA and writes the goldens for `@mermaid-js/layout-tala` (#1463, D783). CI never runs it and needs no Go. The goldens and their formats are described in [packages/conformance/src/tala/README.md](../../packages/conformance/src/tala/README.md).

It is not a published package and not a pnpm workspace member.

## Install Go 1.27.4

The goldens are made with Go 1.27.4 exactly. The oracle stops on any other version.

- macOS: `brew install go`, or the installer from <https://go.dev/dl/>.
- Any platform: `go install golang.org/dl/go1.27.4@latest && go1.27.4 download`, then use `go1.27.4` in place of `go`.
- With a newer Go already installed: `GOTOOLCHAIN=go1.27.4 go run .` downloads and uses 1.27.4.

Node 22 or newer must be on the `PATH`. The oracle runs its programs in Node as WebAssembly (see below).

## Regenerate

From this folder:

```bash
go run .
```

It takes about two and a half minutes. It replaces `packages/conformance/src/tala/generated/` and writes the same bytes each time. Then run the spec:

```bash
pnpm vitest run packages/conformance/src/tala
```

Flags, for work on the oracle itself:

| Flag | Meaning |
| --- | --- |
| `-out <dir>` | Write somewhere else. Required with `-only` and `-target native`, so that the committed folder stays whole. |
| `-only <text>` | Run only the cases whose `family/name` contains the text. Skips stages and vectors. |
| `-target native` | Build for this machine instead of WebAssembly. Only for comparisons: see the platform section. |
| `-only authored` | Run only the authored cases and the `PlaceCompound` vector, in about a minute. Needs its own `-out`. `vectors/compound.json` then has only the records of the authored cases, since TALA's layouts are not written in that run. |
| `-keep` | Keep the temporary build folder and print its path. |
| `-check <files>` | Read each graph JSON file (comma-separated) with TALA's own decoder and lay it out with seeds 1, 2 and 3. Prints each seed's penalty and area, and writes nothing. For graphs that something other than TALA wrote: the Mermaid adapter's (`inputs/mermaid/`). |
| `-try-reroute <files>` | Read each laid-out graph JSON file (comma-separated) and reroute its edges as the reroute records do (all of them, then every second one), with the node labels and with their text cleared. Prints both sets of routes and whether the labels change one, and writes nothing. For making a hand-made case in `cases/`. |

## The pin

`go.mod` requires `github.com/d2lang/d2 v0.10.1-0.20261127151644-411e9ce52315`, the pseudo-version of d2 commit `411e9ce52` (D784 and the spec). `pin.go` imports TALA's package under a build tag that is never set, only so that `go mod tidy` keeps the requirement. `go.sum` holds the module's hash.

To move the pin, change the version in `go.mod` (`go get github.com/d2lang/d2@<commit>`), run `go mod tidy`, regenerate, and update the commit in the spec and in `goldens.spec.ts`.

## How it runs TALA

TALA's engine is in d2's `internal/` tree, so no module outside d2 may import it. Go's `-overlay` flag cannot add files to a module in the module cache either. The oracle therefore:

1. downloads the pinned d2 module with `go mod download`;
2. copies it to a temporary folder;
3. adds the files of `_inject/` to the copy: `engine_oracle.go` joins the `internal/engine` package, so it can reach the unexported pipeline, `routing_oracle.go` joins `internal/routing`, so it can reach the unexported OVG builder, `placement_oracle.go` joins `internal/placement`, so it can reach the unexported cluster optimization, and `main.go` (with `postprocess.go` and `labels.go`) becomes the package `internal/taloracle`, which may import TALA's internal packages;
4. builds that package with `-tags scheduler.none` (seeds and route flavors one after another, `seeds_nosched.go` and `routing/flavors_nosched.go`), for `js/wasm`;
5. runs it in Node with Go's own `lib/wasm/wasm_exec_node.js`;
6. builds and runs `vectors/` the same way;
7. checks that each layout output equals TALA's own `graph.exp.json`, and writes `manifest.json`.

The `_inject/` folder starts with an underscore, so the Go tool ignores it in this module. The driver changes no stage. It runs each case the way TALA's tests do:

| Family | Seed | Runner, as in TALA's tests |
| --- | --- | --- |
| `layout` | 123 | `newPipeline` and `runAllStages`, as `TestGraphs` |
| `ovg` | 123 | `runLayout` with validation and routing snapshots, as `TestBuildOVGFromGraph` |
| `regression` | its own seed | `runLayout` with validation, as `TestAutolayoutRegression` |

The regression seeds are copied from `autolayout_test.go` into `_inject/main.go`. The driver stops if a regression file has no seed there.

Nine cases also get a snapshot after every pipeline stage (`stageCases` in `main.go`). They are chosen so that every stage changes something in at least one of them, which is what a stage's port is checked against. To find a case for a stage, put every case in `stageCases`, run with `-out <dir>`, and look for the stage entries whose `graph` is not `null`. No TALA input changes anything at `Crosshatch`, `SimplifyEdgeRoutes`, `ReorderDuplicates` or `ShortcutEdgeRoutes`: not its testdata, nor its 19 benchmark inputs (`testdata/benchmark`), nor the 3 Mermaid inputs #1477 had (now in `inputs/mermaid/`). Small random inputs do change the first three, and the oracle keeps five of them in `inputs/` for the post-processing records (`postprocessCases` in `_inject/postprocess.go`). `ShortcutEdgeRoutes` changes in no pipeline input; Go's results on built graphs (`built/postprocess.json`) stand for it. A stage case may be of any family: it runs through the stage runner with its own seed, and `goldens.spec.ts` checks that its last snapshot equals the case's output file.

The same nine cases also get objective values (`objectives/<case>.json`): the placement cost functions (`internal/placementcost`, #1470) score the graph of every stage snapshot in which all nodes are placed. Each value is scored on a fresh read of the snapshot with a context that cannot be cancelled, so the scoring cannot disturb the run (`writeObjectives` in `_inject/main.go`).

Every case also runs once per D2 default seed (1, 2, 3) through `engine.Layout`, and `quality.EvaluateWithArea` scores each result, as D2's seed selection does. `cases.json` keeps the scores and a hash of each result, not the graphs.

## Which platform gives the pure-Go results

The answer is neither arm64 nor amd64. The oracle builds for `js/wasm`. Measured on 2026-11-28 with Go 1.27.4 on an Apple M-series Mac:

- **arm64 fuses multiply-adds.** The Go compiler turns `x*y + z` into one `FMADD` instruction on arm64, as the Go spec allows. A fused result is rounded once, so it can differ in the last bit. JavaScript never fuses. This applies to all of TALA's arithmetic and to the pure-Go code inside `math`. arm64 also uses assembly for `math.Exp`, which `Pow` calls.
- **amd64 uses assembly** for `Hypot`, `Exp` and `Log`, and its `Exp` uses FMA when the CPU has it. amd64 was not measured: this Mac has no Rosetta.
- **js/wasm** uses the pure-Go code for every function except the exact ones (`Sqrt`, `Floor`, `Ceil`, `Trunc`), and WebAssembly has no fused multiply-add. Each operation is rounded once, as in JavaScript.

What differed between `-target native` (darwin/arm64) and js/wasm:

- Math vectors with the same inputs: Hypot 3 of 1,020 results, Pow 1 of 956, Sin 1 of 300, Cos 2 of 316, Exp 2 of 241, Log 2 of 423, Log2 14 of 421, Acos 30 of 447. Atan2, Mod and Round did not differ. Many random inputs differed too, since the generator's own arithmetic was fused.
- Layouts: one of 62 final layouts (`regression/node_placement_shift_1`, one label position). The rest, the stage snapshots and every seed score were equal.
- A native arm64 build with fusion turned off (`-gcflags=all=-d=fmahash=n`) gave the same layouts as js/wasm. So fusion alone caused the layout difference.
- TALA's own layout goldens in d2 (`graph.exp.json`) are equal to the js/wasm output.

The port therefore matches unfused IEEE arithmetic and Go's pure-Go `math`, which is what JavaScript does (D774).

## Licence

The oracle is one of the three places where MPL-2.0 code may be (D797): it is used only for tests and never published. Ten of its sources hold code taken from TALA or D2, or are in doubt, and have the MPL-2.0 header: `_inject/routing_oracle.go`, `root_oracle.go`, `engine_oracle.go`, `placement_oracle.go` and `main.go`, `vectors/shape.go`, and the overlays `selection_differential`, `packing_pins`, `packing_ordering` and `preprocess_work`. The other thirteen have an MIT note. `built/`, `inputs/authored/` and `inputs/labels/` are MPL-2.0, since they hold TALA's test graphs, edited or as they are; the random inputs, `inputs/mermaid/` and `cases/` are the oracle's own and MIT. `packages/conformance/src/tala/licence-headers.spec.ts` checks every file here. A file that copies a line of TALA or D2, production code or test, takes the MPL-2.0 header.

## Files

| File | Purpose |
| --- | --- |
| `main.go` | Prepares the d2 copy, builds, runs, checks and writes the manifest. |
| `_inject/engine_oracle.go` | Added to `internal/engine`: runs a case, records stage snapshots. |
| `_inject/routing_oracle.go` | Added to `internal/routing`: before an EdgeRouting stage, splits the graph as `RouteGraph` does and builds each subgraph's OVG, so the stage file can say what each routing snapshot was built from and what the build guard counted (#1474). The oracle stops if a build is not the stage's snapshot. On a clone of the graph, it also runs `routeEdgesWithResourceGuards` up to the flavor responses and records each flavor router's routes, distance and work (`routeSearch`, #1475). The clone gets the graph's loop offsets, which TALA's `Clone` leaves out and the stage's choice of nearby nodes reads (#1476). `_inject/main.go` writes the same records for a few more cases, with tables and with self-loops on every shape, to `routes/` (`routeCases`), with the entries around `Preprocess`, whose hidden state routing reads. `OracleRouteAdditional` reroutes chosen edges of a laid-out graph with `routeAdditionalEdgesWithLimits`, for `reroutes/` (#1476): `_inject/main.go` reroutes the final layouts of three cases (`rerouteCases`) and each graph of `cases/`, with the node labels and with their text cleared, and stops unless the labels change a route in every graph of `cases/`. It also writes the `PreprocessHierarchies` records of six more cases to `hierarchy/` (`hierarchyCases`, #1468) and the `PreprocessTrees` records of four more to `trees/` (`treeCases`, #1469), and the `BinPack` records of seven more to `packing/` (`packingCases`, #1473). |
| `cases/*.json` | Laid-out graphs made by hand, in TALA's graph JSON, for the reroute records. `node_label_detour.json`: an edge whose shortest way round an obstacle runs through another node's caption. Try a new one with `-try-reroute`. |
| `_inject/placement_oracle.go` | Added to `internal/placement`: builds the graph of `TestFlipClustersGapReduce` and four variants, each with one cluster, runs node placement's `optimizeClusterWithRollback` on each with a context that cannot be cancelled, and returns every node, the arrangement, the result and the transaction guard's units, for `placement/cluster-flips.json` (#1471). It also builds the graphs of `built/refinement.json`, runs one placement refinement stage on each twelve times and stops if the runs disagree, for `placement/refinement-built.json` (#1472). `_inject/main.go` writes the refinement records of four more cases to `refinement/` (`refinementCases`, #1472). It also writes the discovery records of seven more cases to `grouping/` (`groupingCases`, #1467). |
| `_inject/main.go` | Added as `internal/taloracle`: lists the cases and writes the goldens. |
| `_inject/postprocess.go` | Added to `internal/taloracle` (#1477, review of #1501): writes `postprocess/<case>.json`, compact records of route post-processing for five random inputs of `inputs/` and three TALA inputs (`postprocessCases`), and `routing/postprocess-built.json`, Go's results for the built graphs of `built/postprocess.json`: each graph is read with TALA's decoder, one stage runs on it twelve times, and the oracle stops if the runs disagree. |
| `_inject/authored.go` | Added to `internal/taloracle` (#1497): writes `authored/<name>.json`, the stage files of the authored inputs, run with the engine options each names, and `vectors/compound.json`, Go's `PlaceCompound` with a stream seeded with 0 on laid-out graphs. |
| `inputs/authored/` | The authored inputs (#1497): `<name>.json` in TALA's graph JSON and `index.json`, which says why each is there, its seed, its engine options (`compactSpacing`, `loopClearance`) and whether its stage file keeps the routing snapshots. |
| `_inject/labels.go` | Added to `internal/taloracle` (#1493): writes `labels/<case>.json`, a full stage file for each input of `inputs/labels/` (copied beside as `<case>.input.json`), and `vectors/label.json`: `GetPointOnRoute`, `labelgeom.ArrowheadTopLeft` and the label position tiers, which need the internal packages and so are not made by `vectors/`. |
| `inputs/labels/*.json` | Seven small inputs of the oracle's own with what TALA's cases lack: arrowhead labels, authored label and icon positions, a tree with captions at its parent, and a tree with labelled edges, which tree placement gives unlocked positions and percentages (#1493). Hand-made, in TALA's graph JSON; the oracle copies them byte for byte, so format them before generating and not after. |
| `inputs/*.json` | Small random inputs in TALA's graph JSON, from the review of #1501, in which Go's `Crosshatch`, `SimplifyEdgeRoutes` or `ReorderDuplicates` change the graph. |
| `built/postprocess.json` | The built graphs of `routing/postprocess-built.json`, each with its stage and why it is there. |
| `vectors/main.go` | Test vectors for `math/rand` v1 and the `math` functions (#1465). |
| `vectors/sort.go` | Test vectors for Go's sorts, ties included (#1474). |
| `vectors/shape.go` | Test vectors for d2's shape code as TALA runs it (#1477): unrounded Bezier and ellipse intersections, and `TraceToShapeBorder` over every shape type with the shape wrapped as TALA's `nodeshape.Shape` wraps it. |
| `_inject/root_oracle.go` | Added to d2's root package `d2layouts/d2talalayout` (#1480, D785): `OracleMermaidLayout`, D2's `Layout` as the Mermaid plugin runs it on a graph JSON input: the seeds, the trials, the branch order on the adapter's records and `refineSelectedRoutes`. |
| `_inject/mermaid.go` | Added to `internal/taloracle` (#1480): writes `mermaid/<case>.json` for each input of `inputs/mermaid/`, with the input copied beside as `<case>.input.json`. `-only mermaid` runs only these. |
| `inputs/mermaid/*.json` | The Mermaid adapter's graphs of the chosen fixtures: flowchart's, written by `packages/conformance/src/tala/mermaid.spec.ts`, and one or two of each other graph diagram type (#1483), by `diagram-types.spec.ts` (`-u`). `class-all-types` has the first edge laid out turned round (`reversedForLayout`). |
| `pin.go` | Keeps the d2 requirement in `go.mod`. |
