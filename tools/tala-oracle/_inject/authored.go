// Mermaid's own code, under the MIT License: see the repository's LICENSE.

package main

// The evidence for directions and hierarchy features (#1497): authored inputs
// that no TALA input stands for (`inputs/authored/`, written by hand or derived
// from TALA's own hierarchy inputs), run through the stage runner with the
// engine options they name, and Go's `PlaceCompound` on laid-out graphs.

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/engine"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/hierarchy"
)

// authoredEntry is one line of `inputs/authored/index.json`: the input
// `<name>.json` beside it, why it is there, its seed, the engine options that
// change the hierarchy placement, and whether its stage file keeps the routing
// snapshots (the OVGs of each EdgeRouting, which are large).
type authoredEntry struct {
	Name    string               `json:"name"`
	Why     string               `json:"why"`
	Seed    int64                `json:"seed"`
	Options engine.OracleOptions `json:"options"`
	OVG     bool                 `json:"ovg"`
}

// writeAuthoredCases writes `authored/<name>.json` (a stage file, in the
// format of `stages/<name>.json` with the options in its header) and
// `authored/<name>.input.json` for each entry. It returns each case's final
// graph.
func writeAuthoredCases(ctx context.Context, inputs, out string) (map[string][]byte, error) {
	data, err := os.ReadFile(filepath.Join(inputs, "authored", "index.json"))
	if err != nil {
		return nil, err
	}
	var entries []authoredEntry
	if err := json.Unmarshal(data, &entries); err != nil {
		return nil, err
	}
	finals := map[string][]byte{}
	for _, entry := range entries {
		fmt.Fprintf(os.Stderr, "tala-oracle: authored %s\n", entry.Name)
		final, err := writeAuthoredCase(ctx, inputs, out, entry)
		if err != nil {
			return nil, fmt.Errorf("authored %s: %w", entry.Name, err)
		}
		finals[entry.Name] = final
	}
	return finals, nil
}

func writeAuthoredCase(ctx context.Context, inputs, out string, entry authoredEntry) ([]byte, error) {
	input, err := os.ReadFile(filepath.Join(inputs, "authored", entry.Name+".json"))
	if err != nil {
		return nil, err
	}
	graph, err := readGraph(ctx, input)
	if err != nil {
		return nil, err
	}
	stages, err := engine.OracleRunStagesWith(ctx, graph, entry.Seed, entry.OVG, entry.Options)
	if err != nil {
		return nil, err
	}
	inputPath := filepath.ToSlash(filepath.Join("authored", entry.Name+".input.json"))
	if err := writeFile(filepath.Join(out, inputPath), input); err != nil {
		return nil, err
	}
	header, err := json.Marshal(map[string]any{
		"family":  "authored",
		"name":    entry.Name,
		"seed":    fmt.Sprint(entry.Seed),
		"input":   inputPath,
		"options": entry.Options,
	})
	if err != nil {
		return nil, err
	}
	var document strings.Builder
	document.Write(header[:len(header)-1])
	document.WriteString(",\"stages\":[\n")
	var final json.RawMessage
	var firstRouting []byte
	firstRoutingIndex := 0
	for index, stage := range stages {
		if stage.Graph != nil {
			final = stage.Graph
		}
		if !entry.OVG {
			stage.OVG = nil
			stage.OVGInputs = nil
			stage.RouteSearch = nil
		}
		out := authoredStage{OracleStage: stage}
		if stage.OVGInputs != nil {
			// The second EdgeRouting often routes what the first did: write
			// its snapshots once, and refer to them.
			routing, err := json.Marshal([]any{stage.OVG, stage.OVGInputs, stage.RouteSearch})
			if err != nil {
				return nil, err
			}
			if firstRouting != nil && string(routing) == string(firstRouting) {
				out.OVG, out.OVGInputs, out.RouteSearch = nil, nil, nil
				out.RoutingSameAs = &firstRoutingIndex
			} else if firstRouting == nil {
				firstRouting, firstRoutingIndex = routing, stage.Index
			}
		}
		encoded, err := json.Marshal(out)
		if err != nil {
			return nil, err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return final, writeFile(filepath.Join(out, "authored", entry.Name+".json"), []byte(document.String()))
}

// authoredStage is a stage entry that may refer to the routing snapshots of an
// earlier entry (`routingSameAs`: its index) instead of repeating them.
type authoredStage struct {
	engine.OracleStage
	RoutingSameAs *int `json:"routingSameAs,omitempty"`
}

// compoundSource is a laid-out graph that PlaceCompound is run on: a TALA
// case's final layout or an authored case's.
type compoundSource struct {
	id     string
	source string
	data   func() ([]byte, error)
	// edit, when set, changes the graph read from the source before the run;
	// the record then keeps the edited graph as its `input`.
	edit bool
}

// compoundRecord is what PlaceCompound did to a fresh read of the graph in
// `source` (a file of the goldens): whether it changed the graph, the steps it
// took from its stream, and the graph after it when it did. Go's
// CompoundCandidate gives it a new stream seeded with 0, not the pipeline's.
type compoundRecord struct {
	ID          string `json:"id"`
	Source      string `json:"source"`
	Changed     bool   `json:"changed"`
	RandomDraws uint64 `json:"randomDraws"`
	Error       string `json:"error,omitempty"`
	// Input is the graph the run read, when it is not the file in Source.
	Input json.RawMessage `json:"input,omitempty"`
	After json.RawMessage `json:"after"`
}

// writeCompoundVector writes `vectors/compound.json`.
func writeCompoundVector(ctx context.Context, sources []compoundSource, out string) error {
	var document strings.Builder
	document.WriteString("{\"cases\":[\n")
	for index, s := range sources {
		data, err := s.data()
		if err != nil {
			return err
		}
		record, err := placeCompound(ctx, s, data)
		if err != nil {
			return fmt.Errorf("compound %s: %w", s.id, err)
		}
		encoded, err := json.Marshal(record)
		if err != nil {
			return err
		}
		if index > 0 {
			document.WriteString(",\n")
		}
		document.Write(encoded)
	}
	document.WriteString("\n]}\n")
	return writeFile(filepath.Join(out, "vectors", "compound.json"), []byte(document.String()))
}

func placeCompound(ctx context.Context, s compoundSource, data []byte) (compoundRecord, error) {
	graph, err := readGraph(ctx, data)
	if err != nil {
		return compoundRecord{}, err
	}
	source := &countedSource{source: rand.NewSource(0).(rand.Source64)}
	changed, err := hierarchy.PlaceCompound(ctx, graph, rand.New(source))
	record := compoundRecord{ID: s.id, Source: s.source, Changed: changed, RandomDraws: source.draws}
	if s.edit {
		record.Input = data
	}
	if err != nil {
		record.Error = err.Error()
		return record, nil
	}
	if changed {
		record.After, err = engine.OracleGraphJSON(ctx, graph)
	}
	return record, err
}

// countedSource counts the steps taken from a math/rand source.
type countedSource struct {
	source rand.Source64
	draws  uint64
}

func (s *countedSource) Int63() int64    { s.draws++; return s.source.Int63() }
func (s *countedSource) Uint64() uint64  { s.draws++; return s.source.Uint64() }
func (s *countedSource) Seed(seed int64) { s.source.Seed(seed) }

// compoundCases are the TALA cases whose final layouts PlaceCompound runs on,
// besides the authored cases whose names start with `wrap_`. Found by running
// it on all 62: it changes these five (3 to 7 draws from its stream), and
// leaves the other two as they are.
var compoundCases = []string{
	"layout/container_escape",
	"layout/dejitter_container",
	"layout/hierarchy_inside_containers",
	"layout/medium_length_chain",
	"regression/path_not_found",
	"layout/large_nested",
	"layout/simple_container_hierarchy",
}

// compoundSources lists them. A TALA case's file is its output in `out`, an
// authored case's final graph is kept from its stage run.
func compoundSources(cases []testCase, finals map[string][]byte, out string) []compoundSource {
	var sources []compoundSource
	for _, c := range cases {
		id := c.family + "/" + c.name
		if !slices.Contains(compoundCases, id) {
			continue
		}
		path := filepath.Join(out, c.family, c.name+".output.json")
		if _, err := os.Stat(path); err != nil {
			continue // a run of the authored cases only has no layouts of TALA's
		}
		sources = append(sources, compoundSource{id: id, source: filepath.ToSlash(filepath.Join(c.family, c.name+".output.json")), data: func() ([]byte, error) { return os.ReadFile(path) }})
	}
	names := make([]string, 0, len(finals))
	for name := range finals {
		names = append(names, name)
	}
	slices.Sort(names)
	for _, name := range names {
		if !strings.HasPrefix(name, "wrap_") {
			continue
		}
		final := finals[name]
		sources = append(sources, compoundSource{id: "authored/" + name, source: "authored/" + name + ".json", data: func() ([]byte, error) { return final, nil }})
	}
	if final, ok := finals["wrap_zhs_right_down"]; ok {
		// The blocks of the outer flow grow past the limit on a drawing's size
		// after the placement has drawn from the stream: PlaceCompound
		// declines, and the graph stays as it was.
		sources = append(sources, compoundSource{
			id:     "authored/wrap_zhs_right_down+oversized",
			source: "authored/wrap_zhs_right_down.json",
			edit:   true,
			data:   func() ([]byte, error) { return oversizedBlocks(final) },
		})
	}
	return sources
}

// oversizedBlocks makes every top-level node of a laid-out graph 20,000 wide.
func oversizedBlocks(data []byte) ([]byte, error) {
	var graph map[string]any
	if err := json.Unmarshal(data, &graph); err != nil {
		return nil, err
	}
	top := map[float64]bool{}
	containers, _ := graph["containers"].(map[string]any)
	for _, id := range containers["0"].([]any) {
		top[id.(float64)] = true
	}
	for _, node := range graph["nodes"].([]any) {
		n := node.(map[string]any)
		if top[n["id"].(float64)] {
			n["width"] = 20000.0
		}
	}
	return json.Marshal(graph)
}
