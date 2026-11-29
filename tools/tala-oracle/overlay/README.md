# Overlay tests

Go tests that the oracle does not run. They read what the port has to equal and print it. Run one from a d2 checkout at the pinned commit, with FMA off:

```bash
cd <d2 checkout at 411e9ce52>
echo '{"Replace":{"'$PWD'/d2layouts/d2talalayout/internal/trees/zz_work_test.go":"<this folder>/preprocess_work_test.go.txt"}}' > /tmp/overlay.json
go test -overlay /tmp/overlay.json -gcflags=all=-d=fmahash=n -run TestPrintMinimumWorkLimits -count=1 -v ./d2layouts/d2talalayout/internal/trees
```

`preprocess_work_test.go.txt` prints the smallest work limit at which `PreprocessTrees` and `PlaceTrees` succeed on the graphs of `atomicity_test.go` with every slice at its exact capacity. `packages/layout-tala/src/trees/work-units.spec.ts` holds the values.

`grouping_differential_test.go.txt` (#1467, strengthened after the review of #1502, on its generator) is a random differential of the discovery stages. It generates 3,000 graphs (containers nested three deep, step rows, groups of siblings round shared hubs, nears, captions with long, multi-line and non-ASCII text, and changes made later), runs each through `AddSequences`, `AddClusters`, `AddHubs`, nears on the vessels, `ResetClusters` (every third case), `Cleanup`, `SequenceDefiningEdges`, the changes, `AddSequences`, `ResetClusters`, `AddClusters`, `AddHubs`, `Cleanup` and `AddSequences`, and writes the hash of the graph after each step to `$GROUPING_DIFFERENTIAL_OUT`, with the cases in which TALA's topology preflight stops a stage (`preflightStops`). With `$GROUPING_DIFFERENTIAL_DUMP` set it also writes the text it hashed. It goes in `internal/grouping`, and the output is `packages/layout-tala/src/engine/discovery-differential.json`, byte for byte:

```bash
echo '{"Replace":{"'$PWD'/d2layouts/d2talalayout/internal/grouping/zz_differential_test.go":"<this folder>/grouping_differential_test.go.txt"}}' > /tmp/overlay.json
GROUPING_DIFFERENTIAL_OUT=<checkout>/packages/layout-tala/src/engine/discovery-differential.json \
  go test -overlay /tmp/overlay.json -gcflags=all=-d=fmahash=n -run TestGroupingDifferential -count=1 ./d2layouts/d2talalayout/internal/grouping
```

`packages/layout-tala/src/engine/discovery-differential.spec.ts` has the same generator, draw for draw, runs the port and compares every hash. A change to the generator is made on both sides.

Two smaller overlays print values for single branches, which specs hold. `grouping_values_test.go.txt` (in `internal/grouping`) prints `stepCoversDecoration` at its edges, the band of long and non-ASCII side captions and ancestry through a cluster or sequence vessel, for `packages/layout-tala/src/grouping/step-geometry.spec.ts`. `labelgeom_icon_test.go.txt` (in `internal/labelgeom`) prints `IconSize` at inside, border and outside positions, for `packages/layout-tala/src/labelgeom/icon.spec.ts`. Run them as above, with `-run TestPrintGroupingValues` or `-run TestPrintIconSizes -v`.

`packing_ordering_test.go.txt` (#1473) packs the 1,500 random graphs of `TestPackCandidateOrderingMatchesPlainLoop` and prints, for each seed, the units `Pack`'s guard charged, the first 16 hex digits of the SHA-256 of `orderingFingerprint` after the pack, and the error or `ok`. Put it in `internal/packing` as `zz_ordering_test.go` and run `TestPrintOrderingGraphPacks`; `packages/layout-tala/src/packing/testing/go-ordering-graphs.txt` holds the output (the lines that start with a seed), and `packages/layout-tala/src/packing/ordering-graphs.spec.ts` compares.

`packing_pins_test.go.txt` (#1473, from the review of #1503) builds random graphs that reach what the ordering graphs do not (offset and negative pins, pins outside their container, overlapping pins, pinned and nested containers, nears, hubs, broken routes, work limits), packs each with `packAtomic` and keeps a selection, which it writes to `$PACKING_PINS_OUT`. Put it in `internal/packing` as `zz_pins_test.go`, run `TestPrintPackingPinGraphs` with `PACKING_PINS_OUT=<path>`, and copy the file to `packages/conformance/src/tala/overlay/packing-pins.jsonl`; `packing-pins.spec.ts` compares.
