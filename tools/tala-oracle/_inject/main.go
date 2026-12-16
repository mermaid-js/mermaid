// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported in part from TALA (d2 d2layouts/d2talalayout/internal/placement/
// cluster_optimization_test.go, internal/engine/autolayout_test.go), Copyright 2022 Terrastruct Inc.

// This file is not part of the oracle module. The oracle adds it to the d2
// module as the package internal/taloracle with `go build -overlay`, so that
// it may import TALA's internal packages. See ../README.md.

package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"

	"github.com/d2lang/util-go/xjson"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/engine"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/graphjson"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/placement"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/placementcost"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/quality"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/routing"
	"github.com/d2lang/d2/lib/log"
)

// talaSeed is the seed of TestGraphs and TestBuildOVGFromGraph
// (internal/engine/pipeline_test.go).
const talaSeed = 123

// regressionSeeds is the table of TestAutolayoutRegression
// (internal/engine/autolayout_test.go). Each case has its own seed.
var regressionSeeds = map[string]int64{
	"container_escape_1":        4397197029139916149,
	"container_escape_2":        2314505960588799500,
	"container_escape_3":        5902913841169428614,
	"container_escape_4":        3171783035589032342,
	"container_escape_5":        7778691377623283929,
	"container_escape_6":        1636470363569335365,
	"container_escape_7":        139599530801109251,
	"node_placement_shift_1":    1654996031387964605,
	"node_placement_shift_2":    2432142976454602351,
	"clustering_near":           4970705388244523053,
	"cloud_port_index":          1475938678302850746,
	"edge_balance_never_ending": 123,
	"edge_balance_1":            9034163656351675339,
	"edge_balance_2":            4429140665999086830,
	"edge_balance_3":            8661428079105679616,
	"cluster_overlap":           2029887799644317101,
	"cluster_overlap_2":         4483618397761874234,
	"path_not_found":            562018869481995924,
}

// defaultSeeds are D2's default TALA seeds (d2talalayout.DefaultOptions).
var defaultSeeds = []int64{1, 2, 3}

type testCase struct {
	family string
	name   string
	input  string
	seed   int64
}

type caseRecord struct {
	Family string       `json:"family"`
	Name   string       `json:"name"`
	Seed   int64        `json:"seed,string"`
	Runner string       `json:"runner"`
	Input  string       `json:"input"`
	Output string       `json:"output"`
	OVG    int          `json:"ovgSnapshots,omitempty"`
	Seeds  []seedRecord `json:"seeds"`
}

type seedRecord struct {
	Seed    int64   `json:"seed,string"`
	Penalty float64 `json:"penalty"`
	Area    float64 `json:"area"`
	SHA256  string  `json:"outputSha256"`
	Error   string  `json:"error,omitempty"`
}

func main() {
	testdata := flag.String("testdata", "", "TALA's internal/testdata folder")
	out := flag.String("out", "", "output folder")
	stageCases := flag.String("stages", "", "comma-separated family/name cases that get stage snapshots")
	only := flag.String("only", "", "run only the cases whose family/name contains this text")
	check := flag.String("check", "", "comma-separated graph JSON files to read and lay out; writes nothing")
	reroutes := flag.String("reroutes", "", "comma-separated laid-out graph JSON files that get reroute records")
	tryReroutes := flag.String("try-reroute", "", "comma-separated laid-out graph JSON files to reroute; writes nothing")
	refinementBuilt := flag.String("refinement", "", "the built refinement graphs (built/refinement.json)")
	inputs := flag.String("inputs", "", "the oracle's own inputs (inputs/)")
	postprocessBuilt := flag.String("postprocess", "", "the built post-processing graphs (built/postprocess.json)")
	flag.Parse()
	ctx := log.Leveled(log.WithDefault(context.Background()), slog.LevelError)
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	if *check != "" {
		for _, path := range splitList(*check) {
			if err := checkFile(ctx, path); err != nil {
				fail(fmt.Errorf("check %s: %w", path, err))
			}
		}
		return
	}
	if *tryReroutes != "" {
		for _, path := range splitList(*tryReroutes) {
			if err := tryReroute(ctx, path); err != nil {
				fail(fmt.Errorf("reroute %s: %w", path, err))
			}
		}
		return
	}
	if *testdata == "" || *out == "" {
		fail(fmt.Errorf("-testdata and -out are required"))
	}

	cases, err := listCases(*testdata)
	if err != nil {
		fail(err)
	}
	var records []caseRecord
	for _, c := range cases {
		id := c.family + "/" + c.name
		if *only != "" && !strings.Contains(id, *only) {
			continue
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: %s (seed %d)\n", id, c.seed)
		record, err := runCase(ctx, c, *out)
		if err != nil {
			fail(fmt.Errorf("%s: %w", id, err))
		}
		records = append(records, record)
	}
	for _, id := range splitList(*stageCases) {
		c, ok := findCase(cases, id)
		if !ok {
			fail(fmt.Errorf("stage case %s not found", id))
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: stages %s\n", id)
		if err := runStages(ctx, c, *out); err != nil {
			fail(fmt.Errorf("stages %s: %w", id, err))
		}
	}
	if *only == "" {
		if err := writeBenchmarkObjectives(ctx, *testdata, *out); err != nil {
			fail(err)
		}
		if err := writeClusterFlips(*out); err != nil {
			fail(err)
		}
		if err := writeRouteCases(ctx, cases, *testdata, *out); err != nil {
			fail(err)
		}
		if err := writeRerouteCases(ctx, cases, splitList(*reroutes), *out); err != nil {
			fail(err)
		}
		if err := writeHierarchyCases(ctx, cases, *out); err != nil {
			fail(err)
		}
		if err := writeRefinementCases(ctx, cases, *testdata, *out); err != nil {
			fail(err)
		}
		if *refinementBuilt == "" {
			fail(fmt.Errorf("-refinement is required"))
		}
		if err := writeRefinementBuilt(*refinementBuilt, *out); err != nil {
			fail(err)
		}
		if err := writeTreeCases(ctx, cases, *out); err != nil {
			fail(err)
		}
		if err := writeGroupingCases(ctx, cases, *out); err != nil {
			fail(err)
		}
		if err := writePackingCases(ctx, cases, *out); err != nil {
			fail(err)
		}
		if *inputs == "" || *postprocessBuilt == "" {
			fail(fmt.Errorf("-inputs and -postprocess are required"))
		}
		if err := writePostprocessCases(ctx, cases, *testdata, *inputs, *out); err != nil {
			fail(err)
		}
		if err := writePostprocessBuilt(ctx, *postprocessBuilt, *out); err != nil {
			fail(err)
		}
		if err := writeLabelCases(ctx, *inputs, *out); err != nil {
			fail(err)
		}
		if err := writeLabelVectors(*out); err != nil {
			fail(err)
		}
		if err := writeMermaidCases(ctx, *inputs, *out); err != nil {
			fail(err)
		}
	}
	if *only == "mermaid" {
		if err := writeMermaidCases(ctx, *inputs, *out); err != nil {
			fail(err)
		}
	}
	if *only == "" || *only == "authored" {
		finals, err := writeAuthoredCases(ctx, *inputs, *out)
		if err != nil {
			fail(err)
		}
		if err := writeCompoundVector(ctx, compoundSources(cases, finals, *out), *out); err != nil {
			fail(err)
		}
	}
	index := map[string]any{
		"goos":   runtime.GOOS,
		"goarch": runtime.GOARCH,
		"cases":  records,
	}
	if err := writeFile(filepath.Join(*out, "cases.json"), append(xjson.Marshal(index), '\n')); err != nil {
		fail(err)
	}
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "tala-oracle:", err)
	os.Exit(1)
}

func splitList(list string) []string {
	var items []string
	for _, item := range strings.Split(list, ",") {
		if item = strings.TrimSpace(item); item != "" {
			items = append(items, item)
		}
	}
	return items
}

func findCase(cases []testCase, id string) (testCase, bool) {
	for _, c := range cases {
		if c.family+"/"+c.name == id {
			return c, true
		}
	}
	return testCase{}, false
}

// listCases finds TALA's layout, ovg and regression cases, in that order and
// sorted by name within a family.
func listCases(testdata string) ([]testCase, error) {
	var cases []testCase
	for _, family := range []string{"layout", "ovg"} {
		entries, err := os.ReadDir(filepath.Join(testdata, family))
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			input := filepath.Join(testdata, family, entry.Name(), "graph.input.json")
			if !entry.IsDir() {
				continue
			}
			if _, err := os.Stat(input); err != nil {
				return nil, fmt.Errorf("%s/%s has no graph.input.json", family, entry.Name())
			}
			cases = append(cases, testCase{family: family, name: entry.Name(), input: input, seed: talaSeed})
		}
	}
	entries, err := os.ReadDir(filepath.Join(testdata, "regression"))
	if err != nil {
		return nil, err
	}
	var names []string
	for _, entry := range entries {
		name, ok := strings.CutSuffix(entry.Name(), ".json")
		if entry.IsDir() || !ok {
			continue
		}
		seed, known := regressionSeeds[name]
		if !known {
			return nil, fmt.Errorf("regression case %s has no seed in the table", name)
		}
		names = append(names, name)
		cases = append(cases, testCase{
			family: "regression",
			name:   name,
			input:  filepath.Join(testdata, "regression", entry.Name()),
			seed:   seed,
		})
	}
	if len(names) != len(regressionSeeds) {
		return nil, fmt.Errorf("regression folder has %d cases, the seed table %d", len(names), len(regressionSeeds))
	}
	return cases, nil
}

func readGraph(ctx context.Context, data []byte) (*layoutgraph.Graph, error) {
	var graph layoutgraph.Graph
	if err := graphjson.Unmarshal(ctx, data, &graph); err != nil {
		return nil, err
	}
	return &graph, nil
}

// goldenBytes formats a graph as TALA's compareGraphGolden does, so that a
// layout golden is byte-equal to TALA's graph.exp.json when both come from
// the same platform.
func goldenBytes(ctx context.Context, graph *layoutgraph.Graph) ([]byte, error) {
	raw, err := engine.OracleGraphJSON(ctx, graph)
	if err != nil {
		return nil, err
	}
	return append(xjson.Marshal(raw), '\n'), nil
}

func runCase(ctx context.Context, c testCase, out string) (caseRecord, error) {
	data, err := os.ReadFile(c.input)
	if err != nil {
		return caseRecord{}, err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return caseRecord{}, err
	}
	record := caseRecord{Family: c.family, Name: c.name, Seed: c.seed}
	switch c.family {
	case "layout":
		record.Runner = "pipeline"
		err = engine.OracleRunGolden(ctx, graph, c.seed)
	case "ovg":
		record.Runner = "runLayout+snapshots"
		record.OVG, err = engine.OracleRunLayout(ctx, graph, c.seed, true)
	default:
		record.Runner = "runLayout"
		_, err = engine.OracleRunLayout(ctx, graph, c.seed, false)
	}
	if err != nil {
		return caseRecord{}, err
	}
	output, err := goldenBytes(ctx, graph)
	if err != nil {
		return caseRecord{}, err
	}
	record.Input = filepath.ToSlash(filepath.Join(c.family, c.name+".input.json"))
	record.Output = filepath.ToSlash(filepath.Join(c.family, c.name+".output.json"))
	if err := writeFile(filepath.Join(out, record.Input), data); err != nil {
		return caseRecord{}, err
	}
	if err := writeFile(filepath.Join(out, record.Output), output); err != nil {
		return caseRecord{}, err
	}
	if objectiveFinalCases[c.family+"/"+c.name] {
		if err := writeFinalObjectives(ctx, c, record.Output, output, out); err != nil {
			return caseRecord{}, err
		}
	}
	record.Seeds, err = runSeeds(ctx, data)
	return record, err
}

// checkFile reads one graph JSON file with TALA's own decoder and lays it out
// once per default seed, as runSeeds does. It writes nothing: it shows that
// TALA accepts a graph that something else wrote, such as the Mermaid adapter.
func checkFile(ctx context.Context, path string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	seeds, err := runSeeds(ctx, data)
	if err != nil {
		return err
	}
	for _, seed := range seeds {
		if seed.Error != "" {
			return fmt.Errorf("seed %d: %s", seed.Seed, seed.Error)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: check %s: %d nodes, %d edges, seed %d: penalty %v, area %v\n",
			filepath.Base(path), len(graph.Nodes), len(graph.Edges), seed.Seed, seed.Penalty, seed.Area)
	}
	return nil
}

// runSeeds lays the input out once per default seed with engine.Layout and
// scores each result as the seed selection does (quality.EvaluateWithArea).
func runSeeds(ctx context.Context, data []byte) ([]seedRecord, error) {
	var records []seedRecord
	for _, seed := range defaultSeeds {
		graph, err := readGraph(ctx, data)
		if err != nil {
			return nil, err
		}
		record := seedRecord{Seed: seed}
		laidOut, err := engine.OracleLayout(ctx, graph, seed)
		if err == nil {
			record.Penalty, record.Area, err = quality.EvaluateWithArea(ctx, laidOut)
		}
		if err != nil {
			record.Error = err.Error()
			records = append(records, record)
			continue
		}
		output, err := goldenBytes(ctx, laidOut)
		if err != nil {
			return nil, err
		}
		sum := sha256.Sum256(output)
		record.SHA256 = hex.EncodeToString(sum[:])
		records = append(records, record)
	}
	return records, nil
}

func runStages(ctx context.Context, c testCase, out string) error {
	data, err := os.ReadFile(c.input)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	// Stage snapshots follow the layout runner (every stage of a new pipeline,
	// no validation, no clone) with the case's own seed. For an ovg or
	// regression case that gives the graph its own runner gives:
	// goldens.spec.ts compares the last snapshot with the case's output file.
	stages, err := engine.OracleRunStages(ctx, graph, c.seed, true)
	if err != nil {
		return err
	}
	// The instrumented run must end where the plain run ends.
	final, err := goldenBytes(ctx, graph)
	if err != nil {
		return err
	}
	plain, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	if err := engine.OracleRunGolden(ctx, plain, c.seed); err != nil {
		return err
	}
	golden, err := goldenBytes(ctx, plain)
	if err != nil {
		return err
	}
	if !slices.Equal(final, golden) {
		return fmt.Errorf("the stage run of %s differs from its final golden", c.name)
	}
	header, err := json.Marshal(map[string]string{
		"family": c.family,
		"name":   c.name,
		"seed":   fmt.Sprint(c.seed),
		"input":  filepath.ToSlash(filepath.Join(c.family, c.name+".input.json")),
	})
	if err != nil {
		return err
	}
	// One stage per line, so that a diff names the stages that changed.
	var document strings.Builder
	document.Write(header[:len(header)-1])
	document.WriteString(",\"stages\":[\n")
	for index, stage := range stages {
		encoded, err := json.Marshal(stage)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	if err := writeFile(filepath.Join(out, "stages", c.name+".json"), []byte(document.String())); err != nil {
		return err
	}
	return writeObjectives(ctx, c, "stages", stages, out)
}

// objectiveFinalCases are cases whose final graph is scored too (`graphSource`
// "output"): the stage cases have no table and no peer containers of one
// size, so two of the functions would be scored 0 everywhere.
var objectiveFinalCases = map[string]bool{
	"layout/self_edges_all_shapes": true, // column indices, but no crossing
	"layout/large_nested":          true, // peer containers of one size: non-zero alignment cost
}

// objectiveBenchmarkCases are inputs of TALA's benchmarks that no golden case
// covers. They have tables whose edges end at table columns, so the column
// crossing cost is non-zero. Each is laid out like a `layout` case (seed 123)
// and only scored; its graph is kept as `benchmark/<name>.output.json`.
var objectiveBenchmarkCases = []string{"18tables", "tables_slow_edge_routing"}

// writeFinalObjectives scores the final graph of a case.
func writeFinalObjectives(ctx context.Context, c testCase, graphFile string, output []byte, out string) error {
	stage := engine.OracleStage{Index: -2, Name: "Output", Graph: output}
	return writeObjectives(ctx, c, graphFile, []engine.OracleStage{stage}, out)
}

// writeBenchmarkObjectives lays out the benchmark inputs and scores them.
func writeBenchmarkObjectives(ctx context.Context, testdata, out string) error {
	for _, name := range objectiveBenchmarkCases {
		fmt.Fprintf(os.Stderr, "tala-oracle: objectives benchmark/%s\n", name)
		data, err := os.ReadFile(filepath.Join(testdata, "benchmark", name+".json"))
		if err != nil {
			return err
		}
		graph, err := readGraph(ctx, data)
		if err != nil {
			return err
		}
		if err := engine.OracleRunGolden(ctx, graph, talaSeed); err != nil {
			return fmt.Errorf("benchmark/%s: %w", name, err)
		}
		output, err := goldenBytes(ctx, graph)
		if err != nil {
			return err
		}
		file := filepath.ToSlash(filepath.Join("benchmark", name+".output.json"))
		if err := writeFile(filepath.Join(out, file), output); err != nil {
			return err
		}
		c := testCase{family: "benchmark", name: name, seed: talaSeed}
		if err := writeFinalObjectives(ctx, c, file, output, out); err != nil {
			return err
		}
	}
	return nil
}

// objectiveOptions are the EdgeLength option sets that placement scores with.
var objectiveOptions = []placementcost.EdgeLengthOptions{
	{},
	{IncludeNodeSizes: true},
	{IncludeNodeSizes: true, EnforceMinimumGap: true, PenalizeDirection: true},
	{PenalizeDirection: true},
}

type objectiveOptionRecord struct {
	IncludeNodeSizes  bool `json:"includeNodeSizes"`
	EnforceMinimumGap bool `json:"enforceMinimumGap"`
	PenalizeDirection bool `json:"penalizeDirection"`
}

type objectiveNodeRecord struct {
	ID             string  `json:"id"`
	EdgeLength     float64 `json:"nodeEdgeLength"`
	SizedLength    float64 `json:"nodeEdgeLengthSized"`
	Symmetry       float64 `json:"nodeSymmetry"`
	ColumnCrossing float64 `json:"columnCrossingCost"`
	// AbductedColumnCrossing is ColumnCrossingCost with one abduction for each
	// edge of the node, that gives the edge its own ends, so that the branch
	// that reads an edge's abduction runs.
	AbductedColumnCrossing float64 `json:"abductedColumnCrossingCost"`
}

type objectiveEntry struct {
	Index                  int                     `json:"index"`
	Name                   string                  `json:"name"`
	Options                []objectiveOptionRecord `json:"options"`
	EdgeLength             []float64               `json:"edgeLength"`
	GraphEdgeCrossings     int64                   `json:"graphEdgeCrossings"`
	ContainerAlignmentCost float64                 `json:"containerAlignmentCost"`
	NodesSymmetry          float64                 `json:"nodesSymmetry"`
	NodesEdgeLength        float64                 `json:"nodesEdgeLength"`
	Nodes                  []objectiveNodeRecord   `json:"nodes"`
}

// writeObjectives scores the graph of every stage snapshot in which all nodes
// are placed, or the one graph of a final case, with the placement cost
// functions (#1470). Each of the four EdgeLength values is scored on a fresh
// read of the snapshot, so nothing that scoring caches (a graph's turn and
// crossing costs are derived on first use) leaks into it. The other values
// share one read, in the order the spec scores them. The scoring cannot
// disturb the pipeline run. The context has no Done channel, so the functions
// run their plain paths (D776). The file is `objectives/<case>.json`, or
// `objectives/final-<case>.json` for a final graph; an entry whose graph the
// stage left unchanged is not repeated.
func writeObjectives(ctx context.Context, c testCase, graphFile string, stages []engine.OracleStage, out string) error {
	ctx = context.WithoutCancel(ctx)
	var entries []objectiveEntry
	for _, stage := range stages {
		if stage.Graph == nil {
			continue
		}
		entry, placed, err := objectivesOf(ctx, stage)
		if err != nil {
			return fmt.Errorf("objectives after %s: %w", stage.Name, err)
		}
		if placed {
			entries = append(entries, entry)
		}
	}
	data, err := json.MarshalIndent(map[string]any{
		"family":    c.family,
		"name":      c.name,
		"graphFile": graphFile,
		"entries":   entries,
	}, "", " ")
	if err != nil {
		return err
	}
	file := c.name + ".json"
	if graphFile != "stages" {
		file = "final-" + file
	}
	return writeFile(filepath.Join(out, "objectives", file), append(data, '\n'))
}

// ownAbductions is one abduction for each edge of the node that gives the edge
// its own ends.
func ownAbductions(node *layoutgraph.Node) []*layoutgraph.EdgeAbduction {
	var abductions []*layoutgraph.EdgeAbduction
	for _, edge := range node.Edges {
		abductions = append(abductions, &layoutgraph.EdgeAbduction{
			Edge:           edge,
			OriginallyFrom: edge.From,
			OriginallyTo:   edge.To,
			CurrentFrom:    edge.From,
			CurrentTo:      edge.To,
		})
	}
	return abductions
}

// objectivesOf scores one snapshot. placed is false when a node has no
// position, which no function scores.
func objectivesOf(ctx context.Context, stage engine.OracleStage) (objectiveEntry, bool, error) {
	entry := objectiveEntry{Index: stage.Index, Name: stage.Name}
	fresh := func() (*layoutgraph.Graph, error) { return readGraph(ctx, stage.Graph) }
	graph, err := fresh()
	if err != nil {
		return entry, false, err
	}
	if len(graph.Nodes) == 0 {
		return entry, false, nil
	}
	for _, node := range graph.Nodes {
		if node.TopLeft == nil {
			return entry, false, nil
		}
	}
	for _, options := range objectiveOptions {
		entry.Options = append(entry.Options, objectiveOptionRecord{
			IncludeNodeSizes:  options.IncludeNodeSizes,
			EnforceMinimumGap: options.EnforceMinimumGap,
			PenalizeDirection: options.PenalizeDirection,
		})
		graph, err := fresh()
		if err != nil {
			return entry, false, err
		}
		value, err := placementcost.EdgeLength(ctx, graph, options)
		if err != nil {
			return entry, false, err
		}
		entry.EdgeLength = append(entry.EdgeLength, value)
	}
	if graph, err = fresh(); err != nil {
		return entry, false, err
	}
	if entry.GraphEdgeCrossings, err = placementcost.GraphEdgeCrossings(ctx, graph); err != nil {
		return entry, false, err
	}
	if entry.ContainerAlignmentCost, err = placementcost.ContainerAlignmentCost(ctx, graph); err != nil {
		return entry, false, err
	}
	if entry.NodesSymmetry, err = placementcost.NodesSymmetry(ctx, graph.Nodes, nil); err != nil {
		return entry, false, err
	}
	sized := placementcost.EdgeLengthOptions{IncludeNodeSizes: true}
	if entry.NodesEdgeLength, err = placementcost.NodesEdgeLength(ctx, graph.Nodes, sized); err != nil {
		return entry, false, err
	}
	for _, node := range graph.Nodes {
		record := objectiveNodeRecord{ID: fmt.Sprint(node.ID)}
		if record.EdgeLength, err = placementcost.NodeEdgeLength(ctx, node, placementcost.EdgeLengthOptions{}); err != nil {
			return entry, false, err
		}
		if record.SizedLength, err = placementcost.NodeEdgeLength(ctx, node, sized); err != nil {
			return entry, false, err
		}
		if record.Symmetry, err = placementcost.NodeSymmetry(ctx, node, nil); err != nil {
			return entry, false, err
		}
		if record.ColumnCrossing, err = placementcost.ColumnCrossingCost(ctx, node, nil); err != nil {
			return entry, false, err
		}
		if record.AbductedColumnCrossing, err = placementcost.ColumnCrossingCost(ctx, node, ownAbductions(node)); err != nil {
			return entry, false, err
		}
		entry.Nodes = append(entry.Nodes, record)
	}
	return entry, true, nil
}

func writeFile(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

// clusterFlipInputs are the graphs of placement/cluster-flips.json: the graph
// of TestFlipClustersGapReduce (internal/placement/cluster_optimization_test.go)
// and variants of it, each with one cluster that node placement's
// optimizeCluster may flip.
func clusterFlipInputs() []placement.OracleClusterFlipInput {
	box := func(id int64, x, y, w, h float64) placement.OracleBox {
		return placement.OracleBox{ID: id, X: x, Y: y, Width: w, Height: h}
	}
	gapReduce := placement.OracleClusterFlipInput{
		Name: "flip-gap-reduce",
		Nodes: []placement.OracleBox{
			box(1, 1000, 1000, 200, 100), box(2, 1000, 1660, 200, 100),
			box(3, 1000, 1220, 200, 100), box(4, 1000, 1440, 200, 100),
		},
		Edges:              [][2]int64{{1, 3}, {1, 4}, {3, 2}, {4, 2}},
		ClusterNodes:       []int64{3, 4},
		Vessel:             box(5, 1000, 1220, 200, 320),
		Arrangement:        "Column",
		DesiredArrangement: "Row",
	}
	onlyFlip := gapReduce
	onlyFlip.Name = "flip-only"
	onlyFlip.OnlyFlip = true
	blocked := gapReduce
	blocked.Name = "flip-blocked"
	blocked.Nodes = append(slices.Clone(gapReduce.Nodes), box(6, 1220, 1220, 200, 100))
	sideways := placement.OracleClusterFlipInput{
		Name: "flip-sideways",
		Nodes: []placement.OracleBox{
			box(1, 600, 1220, 200, 100), box(2, 1400, 1220, 200, 100),
			box(3, 1000, 1220, 200, 100), box(4, 1000, 1440, 200, 100),
		},
		Edges:              [][2]int64{{1, 3}, {1, 4}, {3, 2}, {4, 2}},
		ClusterNodes:       []int64{3, 4},
		Vessel:             box(5, 1000, 1220, 200, 320),
		Arrangement:        "Column",
		DesiredArrangement: "Column",
	}
	settled := gapReduce
	settled.Name = "no-flip"
	settled.Arrangement = "Row"
	settled.Nodes = []placement.OracleBox{
		box(1, 1000, 1000, 200, 100), box(2, 1000, 1440, 200, 100),
		box(3, 900, 1220, 200, 100), box(4, 1120, 1220, 200, 100),
	}
	settled.Vessel = box(5, 900, 1220, 420, 100)
	return []placement.OracleClusterFlipInput{gapReduce, onlyFlip, blocked, sideways, settled}
}

// writeClusterFlips writes placement/cluster-flips.json.
func writeClusterFlips(out string) error {
	results, err := placement.OracleClusterFlips(clusterFlipInputs())
	if err != nil {
		return err
	}
	data, err := json.MarshalIndent(map[string]any{"cases": results}, "", "  ")
	if err != nil {
		return err
	}
	return writeFile(filepath.Join(out, "placement", "cluster-flips.json"), append(data, '\n'))
}

// routeCases get route search records (#1475) without full stage snapshots:
// they have what the stage cases lack: tables (sql_tables has no edge at a
// column) and self-loops on every shape. Adding them to the stage cases would check every ported stage on
// them too. `routeBenchmarkCases` are TALA's benchmark inputs with edges that
// end at table columns, laid out as a layout case is (seed 123).
var routeCases = []string{"ovg/sql_tables", "layout/self_edges_all_shapes"}

var routeBenchmarkCases = []string{"18tables", "tables_slow_edge_routing"}

// writeRouteCases writes `routes/<name>.json`: for each EdgeRouting stage that
// routed something, the stage entry before it (with its graph) and the
// EdgeRouting entry with its OVG inputs and route search; and the same two
// entries for Preprocess. The file has the
// shape of a stage file with only those entries. The OVG snapshots are left
// out for their size: the routes hold the OVG points they pass.
func writeRouteCases(ctx context.Context, cases []testCase, testdata, out string) error {
	var all []testCase
	for _, id := range routeCases {
		c, ok := findCase(cases, id)
		if !ok {
			return fmt.Errorf("route case %s not found", id)
		}
		all = append(all, c)
	}
	for _, name := range routeBenchmarkCases {
		all = append(all, testCase{family: "benchmark", name: name, seed: talaSeed, input: filepath.Join(testdata, "benchmark", name+".json")})
	}
	for _, c := range all {
		fmt.Fprintf(os.Stderr, "tala-oracle: routes %s/%s\n", c.family, c.name)
		if err := runRouteCase(ctx, c, out); err != nil {
			return fmt.Errorf("routes %s/%s: %w", c.family, c.name, err)
		}
	}
	return nil
}

// rerouteCases get reroute records (#1476): chosen edges of a laid-out graph
// are routed again by routeAdditionalEdgesWithLimits, the coordinator of
// TALA's standalone router. It is the one place where the routers go round
// node labels, so each selection is rerouted twice, with the node labels and
// with their text cleared.
//
// rerouteCases are TALA cases, whose final layout is rerouted: self-loops with
// labels, containers, tables. No node label of TALA's testdata changes a
// route, so the files of -reroute (tools/tala-oracle/cases) are laid-out
// graphs made by hand in which one does. The oracle stops unless the labels
// change a route in every such file.
var rerouteCases = []string{"layout/self_edges_large", "layout/large_nested", "ovg/sql_tables"}

// rerouteSelections say which edges are rerouted: all of them, or every second
// one, so that the others' routes are kept as obstacles and kept loops reserve
// their corners.
var rerouteSelections = []string{"all", "odd"}

type rerouteSelection struct {
	Select string                    `json:"select"`
	Edges  []layoutgraph.EntityID    `json:"edges"`
	Guard  routing.OracleOVGGuard    `json:"guard"`
	Routes []routing.OracleEdgeRoute `json:"routes"`
	// WithoutNodeLabels are the routes of the same reroute on the graph with
	// every node label's text cleared: the search then has no label boxes.
	WithoutNodeLabels []routing.OracleEdgeRoute `json:"withoutNodeLabels"`
}

func selectedEdges(graph *layoutgraph.Graph, selection string) []*layoutgraph.Edge {
	var edges []*layoutgraph.Edge
	for index, edge := range graph.Edges {
		if selection == "all" || index%2 == 1 {
			edges = append(edges, edge)
		}
	}
	return edges
}

func reroute(ctx context.Context, laidOut []byte, selection string, clearLabels bool) ([]*layoutgraph.Edge, []routing.OracleEdgeRoute, routing.OracleOVGGuard, error) {
	graph, err := readGraph(ctx, laidOut)
	if err != nil {
		return nil, nil, routing.OracleOVGGuard{}, err
	}
	if clearLabels {
		for _, node := range graph.Nodes {
			if node.Label != nil {
				node.Label.Text = ""
			}
		}
	}
	edges := selectedEdges(graph, selection)
	routes, guard, err := routing.OracleRouteAdditional(ctx, graph, edges)
	return edges, routes, guard, err
}

// rerouteSelectionsOf reroutes each selection of a laid-out graph, and says
// whether the node labels changed a route in any of them.
func rerouteSelectionsOf(ctx context.Context, laidOut []byte) ([]rerouteSelection, bool, error) {
	var selections []rerouteSelection
	labelsMatter := false
	for _, selection := range rerouteSelections {
		edges, routes, guard, err := reroute(ctx, laidOut, selection, false)
		if err != nil {
			return nil, false, fmt.Errorf("%s: %w", selection, err)
		}
		_, unlabelled, _, err := reroute(ctx, laidOut, selection, true)
		if err != nil {
			return nil, false, fmt.Errorf("%s without node labels: %w", selection, err)
		}
		record := rerouteSelection{Select: selection, Edges: []layoutgraph.EntityID{}, Guard: guard, Routes: routes, WithoutNodeLabels: unlabelled}
		for _, edge := range edges {
			record.Edges = append(record.Edges, edge.ID)
		}
		if !slices.EqualFunc(routes, unlabelled, func(a, b routing.OracleEdgeRoute) bool {
			return a.Edge == b.Edge && slices.Equal(a.Points, b.Points)
		}) {
			labelsMatter = true
		}
		selections = append(selections, record)
	}
	return selections, labelsMatter, nil
}

func writeReroute(out, family, name, graphFile string, selections []rerouteSelection) error {
	document := map[string]any{
		"family":     family,
		"name":       name,
		"graph":      graphFile,
		"selections": selections,
	}
	return writeFile(filepath.Join(out, "reroutes", name+".json"), append(xjson.Marshal(document), '\n'))
}

// writeRerouteCases writes `reroutes/<name>.json` for the rerouteCases, from
// their output files, and for each hand-made file, which it copies to
// `reroutes/<name>.graph.json`.
func writeRerouteCases(ctx context.Context, cases []testCase, files []string, out string) error {
	for _, id := range rerouteCases {
		c, ok := findCase(cases, id)
		if !ok {
			return fmt.Errorf("reroute case %s not found", id)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: reroutes %s\n", id)
		graphFile := filepath.ToSlash(filepath.Join(c.family, c.name+".output.json"))
		laidOut, err := os.ReadFile(filepath.Join(out, graphFile))
		if err != nil {
			return err
		}
		selections, _, err := rerouteSelectionsOf(ctx, laidOut)
		if err != nil {
			return fmt.Errorf("reroutes %s: %w", id, err)
		}
		if err := writeReroute(out, c.family, c.name, graphFile, selections); err != nil {
			return err
		}
	}
	for _, path := range files {
		name := strings.TrimSuffix(filepath.Base(path), ".json")
		fmt.Fprintf(os.Stderr, "tala-oracle: reroutes cases/%s\n", name)
		laidOut, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		selections, labelsMatter, err := rerouteSelectionsOf(ctx, laidOut)
		if err != nil {
			return fmt.Errorf("reroutes cases/%s: %w", name, err)
		}
		if !labelsMatter {
			return fmt.Errorf("reroutes cases/%s: the node labels change no route", name)
		}
		graphFile := filepath.ToSlash(filepath.Join("reroutes", name+".graph.json"))
		if err := writeFile(filepath.Join(out, graphFile), laidOut); err != nil {
			return err
		}
		if err := writeReroute(out, "cases", name, graphFile, selections); err != nil {
			return err
		}
	}
	return nil
}

// tryReroute reroutes one laid-out graph file and prints what happened. It
// writes nothing: it is for making a hand-made case.
func tryReroute(ctx context.Context, path string) error {
	laidOut, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	selections, labelsMatter, err := rerouteSelectionsOf(ctx, laidOut)
	if err != nil {
		return err
	}
	for _, selection := range selections {
		with, err := json.Marshal(selection.Routes)
		if err != nil {
			return err
		}
		without, err := json.Marshal(selection.WithoutNodeLabels)
		if err != nil {
			return err
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: reroute %s, %s:\n  with node labels    %s\n  without node labels %s\n",
			filepath.Base(path), selection.Select, with, without)
	}
	fmt.Fprintf(os.Stderr, "tala-oracle: reroute %s: node labels change a route: %v\n", filepath.Base(path), labelsMatter)
	return nil
}

func runRouteCase(ctx context.Context, c testCase, out string) error {
	data, err := os.ReadFile(c.input)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	stages, err := engine.OracleRunStages(ctx, graph, c.seed, true)
	if err != nil {
		return err
	}
	var kept []engine.OracleStage
	var last json.RawMessage
	for index, stage := range stages {
		routed := stage.Name == "EdgeRouting" && stage.RouteSearch != nil
		// Preprocess sets state that graph JSON does not hold and routing reads
		// (loop offsets, margins): its entry and the one before let the harness
		// run it alone and carry that state over (#1476).
		if (routed || stage.Name == "Preprocess") && index > 0 {
			before := stages[index-1]
			before.Graph = last
			before.OVG = nil
			before.OVGInputs = nil
			before.RouteSearch = nil
			stage.OVG = nil
			kept = append(kept, before, stage)
		}
		if stage.Graph != nil {
			last = stage.Graph
		}
	}
	header, err := json.Marshal(map[string]string{
		"family": c.family,
		"name":   c.name,
		"seed":   fmt.Sprint(c.seed),
	})
	if err != nil {
		return err
	}
	var document strings.Builder
	document.Write(header[:len(header)-1])
	document.WriteString(",\"stages\":[\n")
	for index, stage := range kept {
		encoded, err := json.Marshal(stage)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, "routes", c.name+".json"), []byte(document.String()))
}

// hierarchyCases get PreprocessHierarchies records (#1468) without full stage
// snapshots: they are the cases besides the stage case hierarchy_subgraphs in
// which that stage changes something. Their full stage files would add about
// 4.4 MB.
var hierarchyCases = []string{
	"layout/one_container",
	"layout/simple_container_hierarchy",
	"layout/hierarchy_4_levels_1_source",
	"layout/all_shapes",
	"layout/hierarchy_container_no_crossings",
	"layout/large_hierarchy",
}

// hierarchyCaseStages are the entries a hierarchy case keeps: the state before
// Preprocess (so that the port can run Preprocess for its hidden state), the
// state before PreprocessHierarchies, and its own entry.
var hierarchyCaseStages = []string{"PreprocessSequences", "PreprocessTrees", "PreprocessHierarchies"}

// writeHierarchyCases writes `hierarchy/<name>.json`: the shape of a stage file
// with only the entries of hierarchyCaseStages, each with the graph as it was
// after that stage.
func writeHierarchyCases(ctx context.Context, cases []testCase, out string) error {
	for _, id := range hierarchyCases {
		c, ok := findCase(cases, id)
		if !ok {
			return fmt.Errorf("hierarchy case %s not found", id)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: hierarchy %s\n", id)
		if err := runRecordCase(ctx, c, out, "hierarchy", hierarchyCaseStages, true); err != nil {
			return fmt.Errorf("hierarchy %s: %w", id, err)
		}
	}
	return nil
}

// runRecordCase writes `<folder>/<name>.json`: the entries of keptStages, the
// last of which must change the graph when mustChange is set, each with the graph as it was after it.
func runRecordCase(ctx context.Context, c testCase, out, folder string, keptStages []string, mustChange bool) error {
	own := keptStages[len(keptStages)-1]
	data, err := os.ReadFile(c.input)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	stages, err := engine.OracleRunStages(ctx, graph, c.seed, false)
	if err != nil {
		return err
	}
	var kept []engine.OracleStage
	var last json.RawMessage
	for _, stage := range stages {
		if stage.Graph != nil {
			last = stage.Graph
		}
		if !slices.Contains(keptStages, stage.Name) {
			continue
		}
		if mustChange && stage.Name == own && stage.Graph == nil {
			return fmt.Errorf("%s changes nothing in %s", own, c.name)
		}
		stage.Graph = last
		stage.OVG = nil
		stage.OVGInputs = nil
		stage.RouteSearch = nil
		kept = append(kept, stage)
	}
	if len(kept) != len(keptStages) {
		return fmt.Errorf("%s has %d of the %d %s entries", c.name, len(kept), len(keptStages), folder)
	}
	header, err := json.Marshal(map[string]string{
		"family": c.family,
		"name":   c.name,
		"seed":   fmt.Sprint(c.seed),
		"input":  filepath.ToSlash(filepath.Join(c.family, c.name+".input.json")),
	})
	if err != nil {
		return err
	}
	var document strings.Builder
	document.Write(header[:len(header)-1])
	document.WriteString(",\"stages\":[\n")
	for index, stage := range kept {
		encoded, err := json.Marshal(stage)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, folder, c.name+".json"), []byte(document.String()))
}

// treeCases get PreprocessTrees records (#1469) without full stage snapshots:
// inputs besides the eight stage cases in which the stage reaches code that
// those eight do not: the branches of a table in the container (sql_tables),
// the merge of tree parts (tree_sentinel_merge), the near and fixed-position
// terminals and the sequence sentinels (dejitter_sequence, edge_balance_2).
var treeCases = []string{
	"layout/dejitter_sequence",
	"layout/tree_sentinel_merge",
	"ovg/sql_tables",
	"regression/edge_balance_2",
}

// treeCaseStages are the entries a tree case keeps: the state before
// Preprocess (so that the port can run Preprocess for its hidden state), the
// state before PreprocessTrees, and its own entry.
var treeCaseStages = []string{"PreprocessSequences", "Preprocess", "PreprocessTrees"}

// writeTreeCases writes `trees/<name>.json`, as writeHierarchyCases writes
// `hierarchy/<name>.json`.
func writeTreeCases(ctx context.Context, cases []testCase, out string) error {
	for _, id := range treeCases {
		c, ok := findCase(cases, id)
		if !ok {
			return fmt.Errorf("tree case %s not found", id)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: trees %s\n", id)
		if err := runRecordCase(ctx, c, out, "trees", treeCaseStages, id != "ovg/sql_tables"); err != nil {
			return fmt.Errorf("trees %s: %w", id, err)
		}
	}
	return nil
}

// refinementCase is a TALA input that decides branches of the placement
// refinement (#1472) that the stage cases leave undecided, with the stage
// entries it keeps: the entries 1 (before Preprocess) and 6 (before
// NodePlacement), so that the port can run those two stages for the hidden
// state it carries (margins, loop offsets, herd assignments), NodePlacement's
// own entry 7, and for each refinement stage the entry before it and its own.
type refinementCase struct {
	id      string
	indexes []int
}

// refinementCases are the inputs the review of #1498 found deciding them:
// 18tables is the only input that runs the table deltas of alignAxes, its tie
// rule and Dejitter's sign flip along the move; cluster_edge_balance the only
// one in which the third AlignAxes (14) changes the graph; dense decides
// BalanceSymmetry's uneven neighbours; container_escape_6 Dejitter's node
// intersection.
var refinementCases = []refinementCase{
	{"benchmark/18tables", []int{1, 6, 7, 9, 10, 22, 23}},
	{"ovg/cluster_edge_balance", []int{1, 6, 7, 12, 13, 14, 15, 16, 17}},
	{"layout/dense", []int{1, 6, 7, 14, 15, 16}},
	{"regression/container_escape_6", []int{1, 6, 7, 22, 23}},
}

// writeRefinementCases writes `refinement/<name>.json`, in the shape of a
// stage file with only the kept entries, each with its graph.
func writeRefinementCases(ctx context.Context, cases []testCase, testdata, out string) error {
	for _, rc := range refinementCases {
		family, name, _ := strings.Cut(rc.id, "/")
		c, ok := findCase(cases, rc.id)
		if family == "benchmark" {
			c, ok = testCase{family: family, name: name, seed: talaSeed, input: filepath.Join(testdata, "benchmark", name+".json")}, true
		}
		if !ok {
			return fmt.Errorf("refinement case %s not found", rc.id)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: refinement %s\n", rc.id)
		if err := runRefinementCase(ctx, c, rc.indexes, out, "refinement", ""); err != nil {
			return fmt.Errorf("refinement %s: %w", rc.id, err)
		}
	}
	return nil
}

// runRefinementCase writes `<folder>/<name>.json` with the kept entries of the
// case's stage run. inputPath, when set, is the header's `input` (relative to
// the output folder); otherwise it is the case's own file there.
func runRefinementCase(ctx context.Context, c testCase, indexes []int, out, folder, inputPath string) error {
	data, err := os.ReadFile(c.input)
	if err != nil {
		return err
	}
	graph, err := readGraph(ctx, data)
	if err != nil {
		return err
	}
	stages, err := engine.OracleRunStages(ctx, graph, c.seed, false)
	if err != nil {
		return err
	}
	var kept []engine.OracleStage
	var last json.RawMessage
	for _, stage := range stages {
		if stage.Graph != nil {
			last = stage.Graph
		}
		if !slices.Contains(indexes, stage.Index) {
			continue
		}
		stage.Graph = last
		stage.OVG = nil
		stage.OVGInputs = nil
		stage.RouteSearch = nil
		kept = append(kept, stage)
	}
	if len(kept) != len(indexes) {
		return fmt.Errorf("%s has %d of the %d entries", c.name, len(kept), len(indexes))
	}
	input := filepath.ToSlash(filepath.Join(c.family, c.name+".input.json"))
	if c.family == "benchmark" {
		input = filepath.ToSlash(filepath.Join("benchmark", c.name+".json"))
	}
	if inputPath != "" {
		input = inputPath
	}
	header, err := json.Marshal(map[string]string{
		"family": c.family,
		"name":   c.name,
		"seed":   fmt.Sprint(c.seed),
		"input":  input,
	})
	if err != nil {
		return err
	}
	var document strings.Builder
	document.Write(header[:len(header)-1])
	document.WriteString(",\"stages\":[\n")
	for index, stage := range kept {
		encoded, err := json.Marshal(stage)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, folder, c.name+".json"), []byte(document.String()))
}

// groupingCases get records of the discovery stages (#1467) without full stage
// snapshots: the inputs besides the stage cases in which PreprocessSequences or
// PreprocessClusters reaches code that the stage cases do not (found by running
// all 53 distinctly named inputs as stage cases and comparing the coverage of
// grouping/): parallel transitions between step rows and step rows that a
// remembered or merged run takes apart (tree-n-seq, container_escape_7,
// dejitter_sequence), clusters in nested containers, of tall nodes, with
// labels and icons, next to a cluster or a sequence (large_nested,
// container_escape_2, self_edges_all_shapes, dense).
var groupingCases = []string{
	"layout/container_escape_2",
	"layout/dejitter_sequence",
	"layout/dense",
	"layout/large_nested",
	"layout/self_edges_all_shapes",
	"layout/tree-n-seq",
	"regression/container_escape_7",
}

// groupingCaseIndexes are the entries a grouping case keeps: Prescale (the state
// before PreprocessSequences), PreprocessSequences (also the state before
// Preprocess, so that the port can run Preprocess for its hidden state),
// PreprocessHierarchies (the state before PreprocessClusters) and
// PreprocessClusters.
var groupingCaseIndexes = []int{0, 1, 4, 5}

// writeGroupingCases writes `grouping/<name>.json`, as writeRefinementCases
// writes `refinement/<name>.json`.
func writeGroupingCases(ctx context.Context, cases []testCase, out string) error {
	for _, id := range groupingCases {
		c, ok := findCase(cases, id)
		if !ok {
			return fmt.Errorf("grouping case %s not found", id)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: grouping %s\n", id)
		if err := runRefinementCase(ctx, c, groupingCaseIndexes, out, "grouping", ""); err != nil {
			return fmt.Errorf("grouping %s: %w", id, err)
		}
	}
	return nil
}

// packingCases get BinPack records (#1473) without full stage snapshots: TALA
// inputs besides the eight stage cases in which BinPack reaches code those
// eight do not (found by running all 53 distinctly named inputs as stage cases
// and comparing the coverage of packing/). simple_container_hierarchy packs
// beside a placed hierarchy and checks a routed container's shrink;
// container_escape_7 fits a square container, refuses the fit and checks moved
// leaves against fixed routes; container_escape_6 has a diagonal route at a
// container; the others decide branches of the same parts. Each keeps the entries 1 and 6, from which the
// port runs Preprocess and NodePlacement for the hidden state it carries, and
// the entries before and after both BinPack stages (18 and 32).
var packingCases = []string{
	"layout/simple_container_hierarchy",
	"regression/container_escape_7",
	"regression/container_escape_2",
	"regression/container_escape_6",
	"layout/large_nested",
	"layout/self_edges_all_shapes",
	"layout/routing_through_center",
}

var packingCaseIndexes = []int{1, 6, 17, 18, 31, 32}

// writePackingCases writes `packing/<name>.json`.
func writePackingCases(ctx context.Context, cases []testCase, out string) error {
	for _, id := range packingCases {
		c, ok := findCase(cases, id)
		if !ok {
			return fmt.Errorf("packing case %s not found", id)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: packing %s\n", id)
		if err := runRefinementCase(ctx, c, packingCaseIndexes, out, "packing", ""); err != nil {
			return fmt.Errorf("packing %s: %w", id, err)
		}
	}
	return nil
}

// writeRefinementBuilt writes placement/refinement-built.json: Go's results for
// the built graphs of tools/tala-oracle/built/refinement.json, the branches of
// the placement refinement that no TALA input decides.
func writeRefinementBuilt(path, out string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var inputs []placement.OracleRefinementInput
	if err := json.Unmarshal(data, &inputs); err != nil {
		return err
	}
	results, err := placement.OracleRefinements(inputs)
	if err != nil {
		return err
	}
	var document strings.Builder
	document.WriteString("{\"cases\":[\n")
	for index, result := range results {
		encoded, err := json.Marshal(result)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, "placement", "refinement-built.json"), []byte(document.String()))
}
