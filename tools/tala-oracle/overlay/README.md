# Overlay tests

Go tests that the oracle does not run. They read what the port has to equal and print it. Run one from a d2 checkout at the pinned commit, with FMA off:

```bash
cd <d2 checkout at 411e9ce52>
echo '{"Replace":{"'$PWD'/d2layouts/d2talalayout/internal/trees/zz_work_test.go":"<this folder>/preprocess_work_test.go.txt"}}' > /tmp/overlay.json
go test -overlay /tmp/overlay.json -gcflags=all=-d=fmahash=n -run TestPrintMinimumWorkLimits -count=1 -v ./d2layouts/d2talalayout/internal/trees
```

`preprocess_work_test.go.txt` prints the smallest work limit at which `PreprocessTrees` and `PlaceTrees` succeed on the graphs of `atomicity_test.go` with every slice at its exact capacity. `packages/layout-tala/src/trees/work-units.spec.ts` holds the values.

`grouping_differential_test.go.txt` (#1467) is a random differential of the discovery stages. It builds 3,000 small graphs from a fixed generator, runs `AddSequences`, `AddClusters`, `AddHubs`, `Cleanup`, `SequenceDefiningEdges` and `AddSequences` again on each, and writes a hash of the graph after each stage to `$GROUPING_DIFFERENTIAL_OUT`; with `$GROUPING_DIFFERENTIAL_DUMP` set it also writes the text it hashed. It goes in `internal/grouping`, and the output is `packages/layout-tala/src/grouping/differential.json`, byte for byte:

```bash
echo '{"Replace":{"'$PWD'/d2layouts/d2talalayout/internal/grouping/zz_differential_test.go":"<this folder>/grouping_differential_test.go.txt"}}' > /tmp/overlay.json
GROUPING_DIFFERENTIAL_OUT=<checkout>/packages/layout-tala/src/grouping/differential.json \
  go test -overlay /tmp/overlay.json -gcflags=all=-d=fmahash=n -run TestGroupingDifferential -count=1 ./d2layouts/d2talalayout/internal/grouping
```

`packages/layout-tala/src/grouping/differential.spec.ts` builds the same graphs with the same generator, runs the port and compares every hash. A change to the generator is made on both sides.
