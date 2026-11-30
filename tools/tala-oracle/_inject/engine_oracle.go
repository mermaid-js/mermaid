// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported in part from TALA (d2 d2layouts/d2talalayout/internal/engine/pipeline.go),
// Copyright 2022 Terrastruct Inc.

// This file is not part of the oracle module. The oracle adds it to TALA's
// internal/engine package with `go build -overlay`, so that it can reach the
// unexported pipeline. It only drives the engine: it changes no stage.

package engine

import (
	"context"
	"encoding/json"
	"fmt"
	"math/rand"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/graphjson"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/loops"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/routing"
)

// OracleGraphJSON serializes a graph the way TALA's own layout goldens do
// (compareGraphGolden in pipeline_test.go): graphjson, then encoding/json.
func OracleGraphJSON(ctx context.Context, graph *layoutgraph.Graph) (json.RawMessage, error) {
	serialized, err := graphjson.Serialize(ctx, graph)
	if err != nil {
		return nil, err
	}
	data, err := json.Marshal(serialized)
	if err != nil {
		return nil, err
	}
	return json.RawMessage(data), nil
}

// OracleRunGolden runs one case as TestGraphs does: a pipeline with the seed,
// every stage, no validation and no clone. The graph is changed in place.
func OracleRunGolden(ctx context.Context, graph *layoutgraph.Graph, seed int64) error {
	return newPipeline(graph, seed, false).runAllStages(ctx)
}

// OracleRunLayout runs one case as TestBuildOVGFromGraph and
// TestAutolayoutRegression do (layoutWithSnapshots): runLayout with
// validation. It returns the number of routing (OVG) snapshots taken.
func OracleRunLayout(ctx context.Context, graph *layoutgraph.Graph, seed int64, storeSnapshots bool) (int, error) {
	p, err := runLayout(ctx, graph, LayoutOptions{Seed: seed}, pipelineInstrumentation{storeSnapshots: storeSnapshots}, true)
	if err != nil {
		return 0, err
	}
	if p == nil {
		return 0, nil
	}
	return len(p.snapshots), nil
}

// OracleLayout runs the engine's public entry point, Layout, which clones the
// input and retries without directed split joins on an extent failure.
func OracleLayout(ctx context.Context, graph *layoutgraph.Graph, seed int64) (*layoutgraph.Graph, error) {
	return Layout(ctx, graph, LayoutOptions{Seed: seed})
}

// countingSource forwards to a math/rand source and counts its steps. Both
// Int63 and Uint64 advance rngSource by one step.
type countingSource struct {
	source rand.Source64
	draws  uint64
}

func (s *countingSource) Int63() int64    { s.draws++; return s.source.Int63() }
func (s *countingSource) Uint64() uint64  { s.draws++; return s.source.Uint64() }
func (s *countingSource) Seed(seed int64) { s.source.Seed(seed) }

// OracleStage is the state after one pipeline stage.
type OracleStage struct {
	Index int    `json:"index"`
	Name  string `json:"name"`
	// RandomDraws counts the steps taken so far from the pipeline's shared
	// math/rand stream (pipeline.random) and from the hierarchy placement's
	// stream (hierarchyPlacement.Random). Both start from the layout seed.
	RandomDraws          uint64 `json:"randomDraws"`
	HierarchyRandomDraws uint64 `json:"hierarchyRandomDraws"`
	// Pipeline flags that later stages read.
	AlignAxesNeeded     bool `json:"alignAxesNeeded"`
	ForceReroute        bool `json:"forceReroute"`
	EdgeRoutingComplete bool `json:"edgeRoutingComplete"`
	// Graph is the graphjson serialization after the stage. It is null when
	// the stage left the serialization unchanged.
	Graph json.RawMessage `json:"graph"`
	// OVG holds the routing snapshots (the engine's storeSnapshots option)
	// taken by an EdgeRouting stage, one per routed subgraph.
	OVG []json.RawMessage `json:"ovg,omitempty"`
	// OVGInputs says, for each routing snapshot, what its OVG was built from:
	// the subgraph's nodes and edges and the nearby nodes, by id. The oracle
	// builds each OVG from them before the stage runs and checks that it is
	// the snapshot the stage took.
	OVGInputs []routing.OracleOVGInput `json:"ovgInputs,omitempty"`
	// RouteSearch says, for each routing snapshot, what the route search did
	// on its OVG: the routes before the search, the edges searched and each
	// flavor router's routes and work (#1475). It is made on a clone of the
	// graph before the stage, so the stage is not disturbed.
	RouteSearch []routing.OracleRouteSearch `json:"routeSearch,omitempty"`
}

// attachOVGInputs keeps the inputs of an EdgeRouting stage that took routing
// snapshots, after checking that the OVG built from each is that snapshot.
// A stage that routed nothing (its routes were complete) took none.
func attachOVGInputs(stage *OracleStage, inputs []routing.OracleOVGInput, built []json.RawMessage) error {
	if len(stage.OVG) == 0 {
		return nil
	}
	if len(built) != len(stage.OVG) {
		return fmt.Errorf("stage %d: built %d OVGs, the stage took %d snapshots", stage.Index, len(built), len(stage.OVG))
	}
	for i := range built {
		if string(built[i]) != string(stage.OVG[i]) {
			return fmt.Errorf("stage %d: the OVG built for subgraph %d is not the stage's snapshot", stage.Index, i)
		}
	}
	stage.OVGInputs = inputs
	return nil
}

// OracleRunStages runs one case like OracleRunGolden and records the state
// after every stage. Index -1 ("Input") is the graph after the reset that
// runAllStages does before its first stage.
func OracleRunStages(ctx context.Context, graph *layoutgraph.Graph, seed int64, withOVG bool) ([]OracleStage, error) {
	return OracleRunStagesWith(ctx, graph, seed, withOVG, OracleOptions{})
}

// OracleOptions are the engine options that change the hierarchy placement
// (`LayoutOptions.CompactHierarchySpacing` and `LoopClearance`), set on the
// pipeline as runLayout sets them (#1497).
type OracleOptions struct {
	CompactSpacing bool `json:"compactSpacing"`
	LoopClearance  bool `json:"loopClearance"`
}

// OracleRunStagesWith is OracleRunStages with options.
func OracleRunStagesWith(ctx context.Context, graph *layoutgraph.Graph, seed int64, withOVG bool, options OracleOptions) ([]OracleStage, error) {
	p := newPipeline(graph, seed, withOVG)
	if options.LoopClearance {
		if err := loops.EnableSeparateCorners(ctx, graph); err != nil {
			return nil, err
		}
		p.hierarchyPlacement.ClearLoopRanks = true
	}
	p.hierarchyPlacement.CompactSpacing = options.CompactSpacing
	pipelineSource := &countingSource{source: rand.NewSource(seed).(rand.Source64)}
	hierarchySource := &countingSource{source: rand.NewSource(seed).(rand.Source64)}
	p.random = rand.New(pipelineSource)
	p.hierarchyPlacement.Random = rand.New(hierarchySource)

	var stages []OracleStage
	var previous string
	record := func(index int, name string) error {
		data, err := OracleGraphJSON(ctx, p.graph)
		if err != nil {
			return fmt.Errorf("serialize after %s: %w", name, err)
		}
		stage := OracleStage{
			Index:                index,
			Name:                 name,
			RandomDraws:          pipelineSource.draws,
			HierarchyRandomDraws: hierarchySource.draws,
			AlignAxesNeeded:      p.alignAxesNeeded,
			ForceReroute:         p.forceReroute,
			EdgeRoutingComplete:  p.edgeRoutingComplete,
		}
		if string(data) != previous {
			stage.Graph = data
			previous = string(data)
		}
		if withOVG && name == "EdgeRouting" {
			for _, snapshot := range p.snapshots {
				ovg, err := json.Marshal(snapshot.ovg)
				if err != nil {
					return fmt.Errorf("serialize OVG after %s: %w", name, err)
				}
				stage.OVG = append(stage.OVG, ovg)
			}
		}
		stages = append(stages, stage)
		return nil
	}

	plan := defaultPipelineStages[:]
	wrapped := make([]pipelineStage, len(plan))
	for index, stage := range plan {
		wrapped[index] = pipelineStage{
			name: stage.name,
			run: func(p *pipeline, ctx context.Context) error {
				if index == 0 {
					if err := record(-1, "Input"); err != nil {
						return err
					}
				}
				var inputs []routing.OracleOVGInput
				var built []json.RawMessage
				var searches []routing.OracleRouteSearch
				if withOVG && stage.name == "EdgeRouting" {
					var err error
					inputs, built, err = routing.OracleOVGInputs(ctx, p.graph)
					if err != nil {
						return fmt.Errorf("OVG inputs before %s: %w", stage.name, err)
					}
					searches, err = routing.OracleRouteSearches(ctx, p.graph)
					if err != nil {
						return fmt.Errorf("route search before %s: %w", stage.name, err)
					}
					if len(searches) != len(inputs) {
						return fmt.Errorf("route search before %s: %d searches for %d subgraphs", stage.name, len(searches), len(inputs))
					}
				}
				if err := stage.run(p, ctx); err != nil {
					return err
				}
				if err := record(index, stage.name); err != nil {
					return err
				}
				if inputs != nil {
					if err := attachOVGInputs(&stages[len(stages)-1], inputs, built); err != nil {
						return err
					}
					if stages[len(stages)-1].OVGInputs != nil {
						stages[len(stages)-1].RouteSearch = searches
					}
				}
				return nil
			},
		}
	}
	p.stages = wrapped
	if err := p.runAllStages(ctx); err != nil {
		return nil, err
	}
	return stages, nil
}
