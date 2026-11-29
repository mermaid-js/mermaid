// Mermaid's own code, under the MIT License: see the repository's LICENSE.

package main

// The evidence for route post-processing (#1477, review of #1501): compact
// stage records of inputs that decide what the eight stage cases leave
// undecided (`postprocess/<case>.json`), and Go's results for built graphs
// that no pipeline input decides (`routing/postprocess-built.json`).

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/graphjson"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/routing"
)

// postprocessCase is an input with the stage entries it keeps: 1, 6 and 7, so
// that the port can run Preprocess and NodePlacement for their hidden state,
// and a run of post-processing entries, each checked against the one before.
type postprocessCase struct {
	id      string
	seed    int64
	indexes []int
}

func entries(from, to int) []int {
	indexes := []int{1, 6, 7}
	for index := from; index <= to; index++ {
		indexes = append(indexes, index)
	}
	return indexes
}

// postprocessCases: five small random inputs (`inputs/`, from the review of
// #1501's 3,000 random pipeline runs) in which Go's Crosshatch (r03625_s7,
// r01985_s2), SimplifyEdgeRoutes (r03488_s1) and ReorderDuplicates
// (r01075_s123, r03795_s1) change the graph, which no TALA input does; and
// three TALA inputs that reach what the stage cases miss: the fixed-port
// balance and channel nudging (tables_slow_edge_routing), port swaps and
// balance crossings (routing_through_center, us_map).
var postprocessCases = []postprocessCase{
	{"random/r01075_s123", 123, entries(21, 35)},
	{"random/r01985_s2", 2, entries(21, 35)},
	{"random/r03488_s1", 1, entries(21, 35)},
	{"random/r03625_s7", 7, entries(21, 35)},
	{"random/r03795_s1", 1, entries(21, 35)},
	{"benchmark/tables_slow_edge_routing", talaSeed, entries(24, 35)},
	{"layout/routing_through_center", talaSeed, entries(24, 35)},
	{"benchmark/us_map", talaSeed, entries(24, 35)},
}

// writePostprocessCases writes `postprocess/<name>.json`, in the shape of a
// refinement record. A random input is copied beside its record as
// `postprocess/<name>.input.json`.
func writePostprocessCases(ctx context.Context, cases []testCase, testdata, inputs, out string) error {
	for _, pc := range postprocessCases {
		family, name, _ := strings.Cut(pc.id, "/")
		c, ok := findCase(cases, pc.id)
		inputPath := ""
		switch family {
		case "benchmark":
			c, ok = testCase{family: family, name: name, seed: pc.seed, input: filepath.Join(testdata, "benchmark", name+".json")}, true
		case "random":
			c, ok = testCase{family: family, name: name, seed: pc.seed, input: filepath.Join(inputs, name+".json")}, true
			inputPath = filepath.ToSlash(filepath.Join("postprocess", name+".input.json"))
			data, err := os.ReadFile(c.input)
			if err != nil {
				return err
			}
			if err := writeFile(filepath.Join(out, inputPath), data); err != nil {
				return err
			}
		}
		if !ok {
			return fmt.Errorf("post-processing case %s not found", pc.id)
		}
		if c.seed != pc.seed {
			return fmt.Errorf("post-processing case %s has seed %d, not %d", pc.id, c.seed, pc.seed)
		}
		fmt.Fprintf(os.Stderr, "tala-oracle: postprocess %s\n", pc.id)
		if err := runRefinementCase(ctx, c, pc.indexes, out, "postprocess", inputPath); err != nil {
			return fmt.Errorf("postprocess %s: %w", pc.id, err)
		}
	}
	return nil
}

// postprocessStages are the stages a built graph can name, by Go's name.
var postprocessStages = map[string]func(context.Context, *layoutgraph.Graph) error{
	"Crosshatch":              routing.Crosshatch,
	"SimplifyEdgeRoutes":      routing.SimplifyEdgeRoutes,
	"SwapEdgePorts":           routing.SwapAllEdgePorts,
	"StraightEdgesFallback":   routing.StraightEdgesFallback,
	"BalanceEdgeSegments":     routing.BalanceEdgeSegments,
	"FixClusterEdgeBranching": routing.FixClusterEdgeBranching,
	"TraceEdgesToShapeBorder": routing.TraceEdgesToShapeBorder,
	"ReorderDuplicates":       routing.ReorderDuplicates,
	"NudgeEdgeChannels":       routing.NudgeEdgeChannels,
	"ShortcutEdgeRoutes":      routing.ShortcutEdgeRoutes,
}

// postprocessInput is one built graph, in TALA's graph JSON, and the stage
// to run on it.
type postprocessInput struct {
	Name  string          `json:"name"`
	Why   string          `json:"why"`
	Stage string          `json:"stage"`
	Graph json.RawMessage `json:"graph"`
}

// postprocessResult is what the stage left: "ok" or Go's error, and the graph
// JSON after it, or null when the stage left it as it was.
type postprocessResult struct {
	Name   string          `json:"name"`
	Why    string          `json:"why"`
	Stage  string          `json:"stage"`
	Graph  json.RawMessage `json:"graph"`
	Result string          `json:"result"`
	After  json.RawMessage `json:"after"`
}

// runPostprocess reads the graph with TALA's decoder, runs the stage and
// writes the graph again, as the port's spec does.
func runPostprocess(ctx context.Context, input postprocessInput) (postprocessResult, error) {
	run, ok := postprocessStages[input.Stage]
	if !ok {
		return postprocessResult{}, fmt.Errorf("unknown stage %q", input.Stage)
	}
	var graph layoutgraph.Graph
	if err := graphjson.Unmarshal(ctx, input.Graph, &graph); err != nil {
		return postprocessResult{}, err
	}
	before, err := graphjson.Marshal(ctx, &graph)
	if err != nil {
		return postprocessResult{}, err
	}
	result := postprocessResult{Name: input.Name, Why: input.Why, Stage: input.Stage, Graph: before, Result: "ok", After: json.RawMessage("null")}
	if err := run(ctx, &graph); err != nil {
		result.Result = "error: " + err.Error()
	}
	after, err := graphjson.Marshal(ctx, &graph)
	if err != nil {
		return postprocessResult{}, err
	}
	if !bytes.Equal(before, after) {
		result.After = after
	}
	return result, nil
}

// writePostprocessBuilt writes routing/postprocess-built.json. Each graph runs
// twelve times; the oracle stops when the runs do not agree, since a result
// that depends on Go's map order is no evidence (D780).
func writePostprocessBuilt(ctx context.Context, path, out string) error {
	data, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var inputs []postprocessInput
	if err := json.Unmarshal(data, &inputs); err != nil {
		return err
	}
	var document strings.Builder
	document.WriteString("{\"cases\":[\n")
	for index, input := range inputs {
		first, err := runPostprocess(ctx, input)
		if err != nil {
			return fmt.Errorf("%s: %w", input.Name, err)
		}
		encoded, err := json.Marshal(first)
		if err != nil {
			return err
		}
		for range 11 {
			again, err := runPostprocess(ctx, input)
			if err != nil {
				return fmt.Errorf("%s: %w", input.Name, err)
			}
			repeated, err := json.Marshal(again)
			if err != nil {
				return err
			}
			if !bytes.Equal(encoded, repeated) {
				return fmt.Errorf("%s: Go's result depends on map order", input.Name)
			}
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, "routing", "postprocess-built.json"), []byte(document.String()))
}
