// This file is not part of the oracle module. The oracle copies it into TALA's
// internal/routing package, so that it can reach the unexported OVG builder.
// It changes no stage: it builds the OVGs that an EdgeRouting stage is about
// to build, on the same subgraphs, and gives them back with what they were
// built from.

package routing

import (
	"context"
	"encoding/json"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
)

// OracleOVGInput is one subgraph that RouteGraph builds an OVG for: its nodes
// and edges in the subgraph's order, and the nodes of other subgraphs inside
// its bounds (the OVG's nearbyNodes), in the order RouteGraph collects them.
type OracleOVGInput struct {
	Nodes  []layoutgraph.EntityID `json:"nodes"`
	Edges  []layoutgraph.EntityID `json:"edges"`
	Nearby []layoutgraph.EntityID `json:"nearby"`
	// Guard is the build guard's account after this subgraph's build. The
	// subgraphs of a stage share one guard, so the counts add up.
	Guard OracleOVGGuard `json:"guard"`
}

// OracleOVGGuard is what an ovgBuildGuard has counted.
type OracleOVGGuard struct {
	Work       uint64 `json:"work"`
	Nodes      uint64 `json:"nodes"`
	Edges      uint64 `json:"edges"`
	Candidates uint64 `json:"candidates"`
}

// OracleOVGInputs splits graph as RouteGraphWithWorkLimit does and builds the
// OVG of each subgraph with edges, with one shared build guard. It returns the
// inputs and each OVG's JSON (MarshalJSON). The split's node ownership is
// restored before it returns, and the graph is left as it was.
func OracleOVGInputs(ctx context.Context, graph *layoutgraph.Graph) ([]OracleOVGInput, []json.RawMessage, error) {
	if graph == nil || len(graph.Edges) == 0 {
		return nil, nil, nil
	}
	guard, err := newRouteWorkGuard(ctx, "EdgeRouting", maxEdgeRoutingStageWorkUnits)
	if err != nil {
		return nil, nil, err
	}
	routingCtx := contextWithRouteAggregateWork(ctx, guard)
	ovgGuard, err := newOVGBuildGuard(routingCtx, defaultOVGBuildLimits())
	if err != nil {
		return nil, nil, err
	}
	subgraphs, splitOwnership, err := graph.SplitSubgraphsTracked(ctx, layoutgraph.SplitOptions{
		IncludeContainers: true,
		IncludeNears:      true,
	}, guard)
	if err != nil {
		return nil, nil, err
	}
	defer splitOwnership.Restore()

	var inputs []OracleOVGInput
	var ovgs []json.RawMessage
	for _, subgraph := range subgraphs {
		if len(subgraph.Edges) == 0 {
			continue
		}
		nearby, err := oracleNearbyNodes(subgraph, subgraphs, guard)
		if err != nil {
			return nil, nil, err
		}
		subgraph.ComputeCellSize()
		ovg, err := buildOVGFromGraphWithGuard(subgraph, nearby, ovgGuard)
		if err != nil {
			return nil, nil, err
		}
		// As the engine's routing snapshot does: JSON, read back, JSON again.
		data, err := json.Marshal(ovg)
		if err != nil {
			return nil, nil, err
		}
		roundTrip := NewOVG(nil)
		if err := json.Unmarshal(data, roundTrip); err != nil {
			return nil, nil, err
		}
		if data, err = json.Marshal(roundTrip); err != nil {
			return nil, nil, err
		}
		input := OracleOVGInput{
			Nodes:  []layoutgraph.EntityID{},
			Edges:  []layoutgraph.EntityID{},
			Nearby: []layoutgraph.EntityID{},
			Guard: OracleOVGGuard{
				Work:       ovgGuard.work,
				Nodes:      ovgGuard.nodes,
				Edges:      ovgGuard.edges,
				Candidates: ovgGuard.candidates,
			},
		}
		for _, node := range subgraph.Nodes {
			input.Nodes = append(input.Nodes, node.ID)
		}
		for _, edge := range subgraph.Edges {
			input.Edges = append(input.Edges, edge.ID)
		}
		for _, node := range nearby {
			input.Nearby = append(input.Nearby, node.ID)
		}
		inputs = append(inputs, input)
		ovgs = append(ovgs, data)
	}
	return inputs, ovgs, nil
}

// oracleNearbyNodes is RouteGraphWithWorkLimit's nodesInBoundingBox: the nodes
// of the other subgraphs inside this one's bounds, overshot, that overlap none
// of its nodes.
func oracleNearbyNodes(subgraph *layoutgraph.Graph, subgraphs []*layoutgraph.Graph, guard *routeWorkGuard) ([]*layoutgraph.Node, error) {
	topLeft, bottomRight, err := routeStageGraphBoundingBox(subgraph, guard)
	if err != nil {
		return nil, err
	}
	topLeft.X -= overshootAmount
	topLeft.Y -= overshootAmount
	bottomRight.X += overshootAmount
	bottomRight.Y += overshootAmount
	nearby := make([]*layoutgraph.Node, 0)
	for _, other := range subgraphs {
		if other == subgraph {
			continue
		}
		for _, node := range other.Nodes {
			if !node.IsWithinBounds(topLeft, bottomRight) {
				continue
			}
			overlaps := false
			for _, own := range subgraph.Nodes {
				if node.DoesOverlapExact(own) {
					overlaps = true
					break
				}
			}
			if !overlaps {
				nearby = append(nearby, node)
			}
		}
	}
	return nearby, nil
}
