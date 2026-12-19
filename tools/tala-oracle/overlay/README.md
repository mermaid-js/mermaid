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

`selection_differential_test.go.txt` (#1479, D786) is the differential of the whole engine: seeds, scoring and selection. It goes in d2's root package, `d2layouts/d2talalayout`, as `zz_selection_test.go`, so that it can call `runLocalSeed`, `runLocalSeeds`, `considerPlacementAxes`, `considerSeedCandidate`, `refineSeedResult`, `considerCompactHierarchy` and `considerLoopClearance` with a `seedInput` read from graph JSON. For each input it writes one JSON line: every default seed's result, the graph of an orientation trial for each seed that recorded an alternative, and the selected result after each step. The format is in the conformance README under `overlay/selection.jsonl`. It needs `-tags scheduler.none`, so that seeds run one after another:

```bash
cd <d2 checkout at 411e9ce52>
T=<checkout>/packages/conformance/src/tala
( cd $T && ls generated/layout/*.input.json generated/ovg/*.input.json generated/regression/*.input.json \
    generated/authored/*.input.json generated/labels/*.input.json generated/postprocess/*.input.json \
    generated/mermaid/*.input.json overlay/selection/*.json | while read f; do echo "$f $T/$f"; done ) > /tmp/selection.list
echo '{"Replace":{"'$PWD'/d2layouts/d2talalayout/zz_selection_test.go":"<this folder>/selection_differential_test.go.txt"}}' > /tmp/overlay.json
TALA_SELECTION_INPUTS=/tmp/selection.list TALA_SELECTION_OUT=$T/overlay/selection.jsonl \
  go test -overlay /tmp/overlay.json -tags scheduler.none -gcflags=all=-d=fmahash=n -run TestSelectionDifferential -count=1 ./d2layouts/d2talalayout
```

It takes about half a minute and writes the same bytes each time. `packages/conformance/src/tala/selection-cases.spec.ts` and `selection.spec.ts` compare the port with it. The native build with FMA off gives the js/wasm oracle's results (D774): the seeds of the 62 TALA cases have the penalty and area of `generated/cases.json`, and `selection-cases.spec.ts` holds the port against both.

`selection_inputs.py` writes the random inputs the differential was run on when #1479 was made, in the graph JSON the Mermaid adapter writes: 3,000 mixed graphs (`python3 selection_inputs.py 3000 <dir>`) and 600 turn graphs (`python3 selection_inputs.py 600 <dir> turn`: a container with no direction of its own under a directed root, its interior a cycle with chords, the container the source of three to five edges, which is what makes Go turn an interior a quarter). List them as above and run the test; `TALA_SELECTION_DUMP=<dir>` also writes every graph it hashes, to find where two results part. The port matched Go on all 3,600. The 26 graphs of `packages/conformance/src/tala/overlay/selection/` are the ones on which Go does what no other input shows: `r…` from the mixed family (the loop clearance or the placement-axes trial replaces the result, a seed records a horizontal source, the compound candidate is taken, every seed fails) and `t…` from the turn family (a horizontal turn that is kept, one that is made and not kept, one that is declined, and trials that follow each distinct direction). The three `pipe_…` files there are not random: they are the Mermaid adapter's graphs of Go's own test of the horizontal turn (`TestHorizontalSourceOrientationConsidersWholeDrawing`), written as `flowchart LR` with a subgraph `pipe` that holds `a --> b --> c` and is the source of three edges (review of #1509): the turn kept, proposed and declined, and not eligible. The oracle copies nothing of this: the files there are the inputs. A penalty or an area that is not finite is written as its text (`"NaN"`): Go selects such a result on some graphs with pins and an outside label, and JSON has no number for it.

`refinement_differential_test.go.txt` (#1480, D785) runs `refineSelectedRoutes` alone on graph JSON and writes the graph before and after it, one line per input. The port was compared with it on 7,404 graphs (the oracle's layouts, 1,500 graphs of `selection_inputs.py` laid out with seeds 1, 2 and 3, and graphs built to reach each refinement: bundles, fans, labelled reciprocal edges, detours round container walls), 1,569 of which Go changes; every graph came out the same. Put it in d2's root package as `zz_refine_test.go` and run `TestRefinementDifferential` as the selection differential runs, with `TALA_REFINE_INPUTS` (lines of `<id> <path> <mode>`, `seeds` to lay the graph out first) and `TALA_REFINE_OUT`. The end-to-end check of the refinements on Mermaid graphs is the Mermaid goldens (`generated/mermaid/`).
