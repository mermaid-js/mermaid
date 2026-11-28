# Overlay tests

Go tests that the oracle does not run. They read what the port has to equal and print it. Run one from a d2 checkout at the pinned commit, with FMA off:

```bash
cd <d2 checkout at 411e9ce52>
echo '{"Replace":{"'$PWD'/d2layouts/d2talalayout/internal/trees/zz_work_test.go":"<this folder>/preprocess_work_test.go.txt"}}' > /tmp/overlay.json
go test -overlay /tmp/overlay.json -gcflags=all=-d=fmahash=n -run TestPrintMinimumWorkLimits -count=1 -v ./d2layouts/d2talalayout/internal/trees
```

`preprocess_work_test.go.txt` prints the smallest work limit at which `PreprocessTrees` and `PlaceTrees` succeed on the graphs of `atomicity_test.go` with every slice at its exact capacity. `packages/layout-tala/src/trees/work-units.spec.ts` holds the values.
