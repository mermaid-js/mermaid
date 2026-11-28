# TALA goldens

<!-- cspell:ignore graphjson ovg testdata talalayout wasm Intn subnormals Hypot Autolayout -->

Goldens for the TypeScript port of D2's TALA layout engine (`@mermaid-js/layout-tala`, #1463, D770). The Go program in [tools/tala-oracle](../../../../tools/tala-oracle/README.md) writes everything in `generated/`. Never edit those files by hand. To regenerate, see that README: `go run .` in `tools/tala-oracle`, about two and a half minutes, byte-reproducible.

`goldens.spec.ts` checks that every file is present, unchanged since the oracle hashed it, and readable. It compares nothing yet: no port exists.

All results come from d2 `411e9ce52`, Go 1.27.4, built with `-tags scheduler.none` for js/wasm. That is the path where Go's arithmetic matches JavaScript's (D774).

## Size

3.2 MB in 132 files: final layouts 1.5 MB, stage snapshots 1.0 MB, test vectors 0.7 MB, indexes 0.1 MB.

## Reading the JSON

- **Entity ids are 64-bit.** Some ids are above 2^53. Read them without loss: `goldens.spec.ts` has a `JSON.parse` reviver that turns them into `bigint` from the number's source text.
- **Floats are exact.** Go writes the shortest text that reads back to the same double, so `JSON.parse` gives the exact bits. Go writes exponents as `1e-07` where JavaScript writes `1e-7`. Compare parsed numbers, not text.

## Files

### `manifest.json`

The d2 module, version and commit, the Go version, the build tags, the platform, the stage cases, and every other file with its size and SHA-256.

### `cases.json`

One entry per case, in the order the oracle ran them: `family`, `name`, `seed` (a decimal string), `runner`, the `input` and `output` paths, `ovgSnapshots` for the ovg family, and `seeds`.

`seeds` has one entry per D2 default seed (1, 2, 3). Each is the result of `engine.Layout` with that seed, scored as D2's seed selection scores it: `penalty`, `area`, and `outputSha256`, the SHA-256 of the result in the same format as an output file. A seed that failed has `error` instead. These are for #1479. The graphs are not kept, to save space.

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

The state after each pipeline stage, for four `layout` cases: `basic_tree` (trees), `clusters` (clusters), `sequence` (sequences) and `hierarchy_subgraphs` (a hierarchy in containers). A ported stage can then be tested alone: load the snapshot before it, run the stage, compare with the snapshot after it.

The file has `family`, `name`, `seed`, `input`, and `stages`, one stage per line. Entry `-1` is `Input`, the graph after the reset that `runAllStages` does before its first stage. Entries `0` to `36` follow `defaultPipelineStages` in `internal/engine/pipeline.go`. Each has:

- `index` and `name`;
- `randomDraws` and `hierarchyRandomDraws`: how many steps the pipeline's `math/rand` stream and the hierarchy placement's stream have taken so far. Both streams start from the case's seed, so a stage test can seed a stream and skip that many steps;
- `alignAxesNeeded`, `forceReroute`, `edgeRoutingComplete`: pipeline flags that later stages read;
- `graph`: the graph in TALA's graph JSON, or `null` when the stage left that JSON unchanged;
- `ovg`, on `EdgeRouting` stages: the routing snapshots that TALA's `storeSnapshots` option takes, one per routed subgraph, as TALA's OVG JSON.

The graph JSON does not hold all of a graph's state, such as placement costs, so a stage may change state that its entry does not show. The last non-null `graph` equals the case's output file.

### `vectors/rand.json`

Go `math/rand` v1, for #1465. Every stream starts from `rand.New(rand.NewSource(seed))`.

- `streams`: `seed`, `op`, an optional `arg`, and `values`. The ops are `Int63`, `Uint64`, `Int31`, `Intn`, `Int31n`, `Int63n`, `Float64`, `Perm` and `Shuffle`. There are 15 seeds: zero, negative values, values beyond 32 bits, the extremes, 1, 2, 3, 123 and two regression seeds. `Intn`, `Int31n` and `Int63n` have one stream per bound in `arg`. `Perm` and `Shuffle` take the sizes in `arg` one after another from one stream; `Shuffle` starts from `[0, 1, …, n-1]`. Four `Int63` streams with `arg: "long"` have 1,500 values, which wraps the 607-word state twice.
- `mixed`: one stream per seed (1 and 123) that calls every method in a fixed order, 100 rounds.
- Values that can exceed 2^53 (`Int63`, `Uint64`, `Int63n`) are decimal strings. `Float64` values are IEEE 754 bits as 16 hex digits.

### `vectors/math.json`

Go's `math` functions, for #1465: `Hypot`, `Pow`, `Atan2`, `Sin` and `Cos`, which TALA calls, and `Exp`, `Log`, `Log2`, `Acos`, `Mod` and `Round`. `Pow` calls `Exp` and `Log`, and TALA calls the rest too.

Each function has `name`, `arity` and `cases`. A case lists the arguments, then the result, each as IEEE 754 bits in 16 hex digits. The cases are edge values first (signed zeros, infinities, NaN, subnormals, the extremes, multiples of π, and the thresholds of `Exp` and of the sine argument reduction), taken pairwise for two-argument functions, then 400 random inputs at mixed scales.
