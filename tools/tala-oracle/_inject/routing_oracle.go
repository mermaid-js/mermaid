// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported in part from TALA (d2 d2layouts/d2talalayout/internal/routing/coordinator.go,
// graph_stage.go), Copyright 2022 Terrastruct Inc.

// This file is not part of the oracle module. The oracle copies it into TALA's
// internal/routing package, so that it can reach the unexported OVG builder.
// It changes no stage: it builds the OVGs that an EdgeRouting stage is about
// to build, on the same subgraphs, and gives them back with what they were
// built from.

package routing

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/loops"
	"github.com/d2lang/d2/lib/geo"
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

// OracleRouteSearch is what the route search of one routed subgraph did
// (#1475): the routes the coordinator had before the search (tree and loop
// routes), the edges left to search in the subgraph's order, and for each
// flavor router what it found.
type OracleRouteSearch struct {
	Existing []OracleRoute          `json:"existing"`
	Edges    []layoutgraph.EntityID `json:"edges"`
	Flavors  []OracleFlavorSearch   `json:"flavors"`
}

// OracleRoute is a route by its edge and its OVG nodes. A node's kind says
// where the node comes from: 0 a node of its own (not in the OVG), 1 the OVG
// node at its point, 2 the OVG center of the edge's From, 3 of its To.
type OracleRoute struct {
	Edge  layoutgraph.EntityID `json:"edge"`
	Nodes []OracleRouteNode    `json:"nodes"`
}

// OracleRouteNode is one node of an OracleRoute.
type OracleRouteNode struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	Kind int     `json:"kind"`
}

// OracleFlavorSearch is one flavor router: the work its guard had used
// before the router was made (the coordinator may charge it first), after
// the router was made, and after generateRoutes; and the routes, their
// distance or the error.
type OracleFlavorSearch struct {
	Flavor   RouteGenerationFlavor `json:"flavor"`
	Before   uint64                `json:"before"`
	Setup    uint64                `json:"setup"`
	Work     uint64                `json:"work"`
	Distance float64               `json:"distance"`
	Error    string                `json:"error,omitempty"`
	Routes   []OracleRoute         `json:"routes"`
}

func oracleRoute(route *Route, ovg *OVG) OracleRoute {
	out := OracleRoute{Edge: route.GEdge.ID, Nodes: []OracleRouteNode{}}
	for _, node := range route.OVGNodes {
		kind := 0
		switch {
		case node == ovg.Centers[route.GEdge.From]:
			kind = 2
		case node == ovg.Centers[route.GEdge.To]:
			kind = 3
		case ovg.OccupiedPoints[*node.Point] == node:
			kind = 1
		}
		out.Nodes = append(out.Nodes, OracleRouteNode{X: node.X, Y: node.Y, Kind: kind})
	}
	return out
}

// OracleRouteSearches splits a clone of graph as RouteGraphWithWorkLimit does,
// builds each subgraph's OVG and runs the route search of
// routeEdgesWithResourceGuards on it, up to the flavor responses. It works on
// the clone, so graph is left as it was: the existing routes of loops move
// their edges.
func OracleRouteSearches(ctx context.Context, graph *layoutgraph.Graph) ([]OracleRouteSearch, error) {
	if graph == nil || len(graph.Edges) == 0 {
		return nil, nil
	}
	clone, err := layoutgraph.Clone(ctx, graph)
	if err != nil {
		return nil, err
	}
	oracleCopyLoopOffsets(graph, clone)
	guard, err := newRouteWorkGuard(ctx, "EdgeRouting", maxEdgeRoutingStageWorkUnits)
	if err != nil {
		return nil, err
	}
	routingCtx := contextWithRouteAggregateWork(ctx, guard)
	ovgGuard, err := newOVGBuildGuard(routingCtx, defaultOVGBuildLimits())
	if err != nil {
		return nil, err
	}
	subgraphs, splitOwnership, err := clone.SplitSubgraphsTracked(ctx, layoutgraph.SplitOptions{
		IncludeContainers: true,
		IncludeNears:      true,
	}, guard)
	if err != nil {
		return nil, err
	}
	defer splitOwnership.Restore()

	var searches []OracleRouteSearch
	for _, subgraph := range subgraphs {
		if len(subgraph.Edges) == 0 {
			continue
		}
		nearby, err := oracleNearbyNodes(subgraph, subgraphs, guard)
		if err != nil {
			return nil, err
		}
		subgraph.ComputeCellSize()
		ovg, err := buildOVGFromGraphWithGuard(subgraph, nearby, ovgGuard)
		if err != nil {
			return nil, err
		}
		search, err := oracleRouteSearch(routingCtx, subgraph, ovg, ovgGuard)
		if err != nil {
			return nil, err
		}
		searches = append(searches, search)
	}
	return searches, nil
}

// oracleCopyLoopOffsets gives the clone's nodes the loop offsets of the
// graph's (#1476). Clone leaves them out, and the stage's choice of nearby
// nodes reads them through each subgraph's bounds: without them a graph of
// many subgraphs with self-loops is searched on other OVGs than the stage's.
func oracleCopyLoopOffsets(graph, clone *layoutgraph.Graph) {
	offsets := make(map[layoutgraph.EntityID]map[geo.Orientation]float64)
	record := func(node *layoutgraph.Node) {
		if node != nil && node.LoopOffsets != nil {
			offsets[node.ID] = node.LoopOffsets
		}
	}
	apply := func(node *layoutgraph.Node) {
		if node == nil {
			return
		}
		if source, ok := offsets[node.ID]; ok {
			node.LoopOffsets = make(map[geo.Orientation]float64, len(source))
			for orientation, offset := range source {
				node.LoopOffsets[orientation] = offset
			}
		}
	}
	each := func(g *layoutgraph.Graph, visit func(*layoutgraph.Node)) {
		for _, node := range g.Nodes {
			visit(node)
		}
		for vessel, cluster := range g.Clusters {
			visit(vessel)
			for _, node := range cluster.Nodes {
				visit(node)
			}
		}
		for vessel, sequence := range g.Sequences {
			visit(vessel)
			for _, node := range sequence.Nodes {
				visit(node)
			}
		}
	}
	each(graph, record)
	each(clone, apply)
}

// oracleRouteSearch is routeEdgesWithResourceGuards from its existing routes
// to its flavor responses, recording them.
func oracleRouteSearch(ctx context.Context, g *layoutgraph.Graph, ovg *OVG, ovgGuard *ovgBuildGuard) (OracleRouteSearch, error) {
	existingRoutes := make([]*Route, 0)
	isTreeEdge := g.TreeEdgeMap()
	g.AddIsolatedTreeEdges(isTreeEdge)

	var parentByAnnotation map[*layoutgraph.Edge]*layoutgraph.Node
	var annotationCount map[*layoutgraph.Node]int
	existingPortArrowheads := make(map[*OVGNode]map[layoutgraph.Arrowhead]struct{})
	isRouted := map[*layoutgraph.Edge]struct{}{}
	for _, node := range g.Nodes {
		if tree, has := g.NodeToTree[node]; has {
			if _, is := isTreeEdge[tree.SentinelEdge]; !is {
				continue
			}
			route, err := routeSentinelEdge(tree, ovg.Ports, ovg.Centers, existingPortArrowheads)
			if err != nil {
				continue
			}
			e, parent := tree.SentinelEdge, tree.SentinelNode()
			if (e.From == parent && e.SourceArrowheadLabel != nil) || (e.To == parent && e.TargetArrowheadLabel != nil) {
				if parentByAnnotation == nil {
					parentByAnnotation = make(map[*layoutgraph.Edge]*layoutgraph.Node)
					annotationCount = make(map[*layoutgraph.Node]int)
				}
				parentByAnnotation[e] = parent
				annotationCount[parent]++
			}
			existingRoutes = append(existingRoutes, route)
			fromPort := route.OVGNodes[1]
			toPort := route.OVGNodes[len(route.OVGNodes)-2]
			if _, has := existingPortArrowheads[fromPort]; !has {
				existingPortArrowheads[fromPort] = make(map[layoutgraph.Arrowhead]struct{})
			}
			if _, has := existingPortArrowheads[toPort]; !has {
				existingPortArrowheads[toPort] = make(map[layoutgraph.Arrowhead]struct{})
			}
			existingPortArrowheads[fromPort][tree.SentinelEdge.SourceArrowhead] = struct{}{}
			existingPortArrowheads[toPort][tree.SentinelEdge.TargetArrowhead] = struct{}{}
			isRouted[tree.SentinelEdge] = struct{}{}
		} else {
			for _, routedEdge := range loops.Route(node) {
				existingRoutes = append(existingRoutes, makeLoopRoute(routedEdge, routedEdge.Points, ovg))
				isRouted[routedEdge] = struct{}{}
			}
		}
	}
	var treeFallback []*Route
	competingAnnotations := false
	for parent, count := range annotationCount {
		if err := ovgGuard.step(); err != nil {
			return OracleRouteSearch{}, err
		}
		if count > len(ovg.Ports[parent]) {
			delete(annotationCount, parent)
		} else if count > 1 {
			competingAnnotations = true
		}
	}
	if competingAnnotations && len(existingRoutes) == len(g.Edges) {
		treeFallback = existingRoutes
		existingRoutes = make([]*Route, 0, len(treeFallback))
		for _, route := range treeFallback {
			if err := ovgGuard.step(); err != nil {
				return OracleRouteSearch{}, err
			}
			if annotationCount[parentByAnnotation[route.GEdge]] > 1 {
				delete(isRouted, route.GEdge)
			} else {
				existingRoutes = append(existingRoutes, route)
			}
		}
	}

	unroutedEdges := make([]*layoutgraph.Edge, 0, len(g.Edges))
	for _, e := range g.Edges {
		if _, is := isRouted[e]; !is {
			unroutedEdges = append(unroutedEdges, e)
		}
	}
	g.CrossingCost()
	g.TurnCost()
	g.NonCenterPortCost()

	out := OracleRouteSearch{Existing: []OracleRoute{}, Edges: []layoutgraph.EntityID{}, Flavors: []OracleFlavorSearch{}}
	for _, route := range existingRoutes {
		out.Existing = append(out.Existing, oracleRoute(route, ovg))
	}
	for _, e := range unroutedEdges {
		out.Edges = append(out.Edges, e.ID)
	}

	flavors := []RouteGenerationFlavor{ShortestToLongest, LongestToShortest, Default}
	if g.Nodes[0].Hierarchy != nil {
		flavors = []RouteGenerationFlavor{TopDownLeftRight}
	}
	routers := make([]*ovgEdgeRouter, 0, len(flavors))
	records := make([]int, 0, len(flavors))
	var shared ovgRouterShared
	var fallback []selectedRouteUpdate
	for i, flavor := range flavors {
		work, err := newRouteSearchWorkGuard(ctx, flavor, maxRouteSearchWorkUnits)
		if err != nil {
			return OracleRouteSearch{}, err
		}
		if i == 0 && treeFallback != nil {
			fallback, err = prepareSelectedRoutes(ctx, g, treeFallback, nil, work, false)
			if err != nil {
				return OracleRouteSearch{}, err
			}
		}
		record := OracleFlavorSearch{Flavor: flavor, Before: work.used, Routes: []OracleRoute{}}
		router, err := newSharingOVGEdgeRouter(work, ovg, g, existingRoutes, unroutedEdges, &shared)
		record.Setup = work.used
		if err != nil {
			if fallback != nil && errors.Is(err, errRouteSearchWorkLimit) {
				record.Error = err.Error()
				out.Flavors = append(out.Flavors, record)
				continue
			}
			return OracleRouteSearch{}, err
		}
		routers = append(routers, router)
		out.Flavors = append(out.Flavors, record)
		records = append(records, len(out.Flavors)-1)
	}
	responses, err := generateRouteFlavorResponses(ctx, routers, true)
	if err != nil {
		return OracleRouteSearch{}, err
	}
	for i, response := range responses {
		record := &out.Flavors[records[i]]
		record.Work = routers[i].work.used
		if response.Err != nil {
			record.Error = response.Err.Error()
			continue
		}
		record.Distance = response.Distance
		for _, route := range response.Routes {
			record.Routes = append(record.Routes, oracleRoute(route, ovg))
		}
	}
	releaseRouterScratch(routers)
	return out, nil
}

// OracleEdgeRoute is one edge's route after a reroute, by its points.
type OracleEdgeRoute struct {
	Edge   layoutgraph.EntityID `json:"edge"`
	Points []OraclePoint        `json:"points"`
}

// OraclePoint is one route point.
type OraclePoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// OracleRouteAdditional reroutes edges of a laid-out graph as the standalone
// router does before its post-processing (#1476): ComputeCellSize, then
// routeAdditionalEdgesWithLimits, which keeps every other edge's route as an
// obstacle and is the one place where routers go round node labels
// (considerNodeLabels). It returns the rerouted edges' points and what the
// OVG build guard counted. The graph is changed.
func OracleRouteAdditional(ctx context.Context, graph *layoutgraph.Graph, edges []*layoutgraph.Edge) ([]OracleEdgeRoute, OracleOVGGuard, error) {
	graph.ComputeCellSize()
	ovg, err := routeAdditionalEdgesWithLimits(ctx, graph, edges, defaultOVGBuildLimits())
	if err != nil {
		return nil, OracleOVGGuard{}, err
	}
	guard := OracleOVGGuard{
		Work:       ovg.buildGuard.work,
		Nodes:      ovg.buildGuard.nodes,
		Edges:      ovg.buildGuard.edges,
		Candidates: ovg.buildGuard.candidates,
	}
	routes := make([]OracleEdgeRoute, 0, len(edges))
	for _, edge := range edges {
		route := OracleEdgeRoute{Edge: edge.ID, Points: []OraclePoint{}}
		for _, point := range edge.Points {
			route.Points = append(route.Points, OraclePoint{X: point.X, Y: point.Y})
		}
		routes = append(routes, route)
	}
	return routes, guard, nil
}
