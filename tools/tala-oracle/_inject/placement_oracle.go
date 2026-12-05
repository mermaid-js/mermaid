// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported in part from TALA (d2 d2layouts/d2talalayout/internal/placement/
// cluster_optimization_test.go), Copyright 2022 Terrastruct Inc.

// This file is not part of the oracle module. The oracle copies it into TALA's
// internal/placement package, so that it can reach the unexported
// optimizeClusterWithRollback. It changes no stage: it builds small graphs with
// one cluster each, the way TestFlipClustersGapReduce does, runs the cluster
// optimization of node placement on each, and gives back what it left. It also
// builds small placed or routed graphs and runs one refinement stage (#1472) on
// each (OracleRefinements).

package placement

import (
	"context"
	"fmt"
	"reflect"
	"slices"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/grouping"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
	"github.com/d2lang/d2/lib/geo"
)

// OracleBox is a node: its id, top-left corner and size.
type OracleBox struct {
	ID     int64   `json:"id"`
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

// OracleClusterFlipInput is one graph: its nodes in order, its edges by node
// id (Connect, in order), and one cluster of some of those nodes.
type OracleClusterFlipInput struct {
	Name               string      `json:"name"`
	Nodes              []OracleBox `json:"nodes"`
	Edges              [][2]int64  `json:"edges"`
	ClusterNodes       []int64     `json:"clusterNodes"`
	Vessel             OracleBox   `json:"vessel"`
	Arrangement        string      `json:"arrangement"`
	DesiredArrangement string      `json:"desiredArrangement"`
	OnlyFlip           bool        `json:"onlyFlip"`
}

// OracleClusterFlipResult is what optimizeClusterWithRollback returned and
// left: every node and the vessel by id, the cluster's arrangement, and the
// units the transaction guard was charged.
type OracleClusterFlipResult struct {
	OracleClusterFlipInput
	Changed          bool        `json:"changed"`
	Error            string      `json:"error"`
	ArrangementAfter string      `json:"arrangementAfter"`
	After            []OracleBox `json:"after"`
	Work             int64       `json:"work"`
}

// OracleClusterFlips runs each input and returns the results in order.
func OracleClusterFlips(inputs []OracleClusterFlipInput) ([]OracleClusterFlipResult, error) {
	var results []OracleClusterFlipResult
	for _, input := range inputs {
		result, err := oracleClusterFlip(input)
		if err != nil {
			return nil, err
		}
		results = append(results, result)
	}
	return results, nil
}

func oracleClusterFlip(input OracleClusterFlipInput) (OracleClusterFlipResult, error) {
	graph := layoutgraph.NewGraph()
	byID := map[int64]*layoutgraph.Node{}
	for _, box := range input.Nodes {
		node := layoutgraph.NewNode(box.ID, box.Width, box.Height)
		node.TopLeft = geo.NewPoint(box.X, box.Y)
		graph.AddNewNodeToContainer(nil, node)
		byID[box.ID] = node
	}
	graph.ComputeCellSize()
	for _, edge := range input.Edges {
		graph.Connect(byID[edge[0]], byID[edge[1]])
	}
	vessel := layoutgraph.NewNode(input.Vessel.ID, input.Vessel.Width, input.Vessel.Height)
	vessel.TopLeft = geo.NewPoint(input.Vessel.X, input.Vessel.Y)
	var members []*layoutgraph.Node
	for _, id := range input.ClusterNodes {
		members = append(members, byID[id])
	}
	cluster := &layoutgraph.Cluster{
		Nodes:              members,
		Graph:              graph,
		Arrangement:        layoutgraph.ClusterArrangement(input.Arrangement),
		DesiredArrangement: layoutgraph.ClusterArrangement(input.DesiredArrangement),
		Vessel:             vessel,
	}
	vessel.SetClusterVessel(true)
	grouping.AddCluster(graph, cluster)
	oracleAbductClusterEdges(cluster)

	ctx, guard, err := layoutgraph.EnsureTransactionWorkGuard(context.Background(), "OracleClusterFlip")
	if err != nil {
		return OracleClusterFlipResult{}, err
	}
	changed, runErr := optimizeClusterWithRollback(ctx, cluster, input.OnlyFlip, nil)
	result := OracleClusterFlipResult{
		OracleClusterFlipInput: input,
		Changed:                changed,
		ArrangementAfter:       string(cluster.Arrangement),
		Work:                   guard.Used(),
	}
	if runErr != nil {
		result.Error = runErr.Error()
	}
	nodes := append(slices.Clone(members), vessel)
	for _, node := range graph.Nodes {
		if !slices.Contains(nodes, node) {
			nodes = append(nodes, node)
		}
	}
	slices.SortFunc(nodes, func(a, b *layoutgraph.Node) int { return int(a.ID - b.ID) })
	for _, node := range nodes {
		result.After = append(result.After, OracleBox{
			ID: node.ID, X: node.TopLeft.X, Y: node.TopLeft.Y, Width: node.Width, Height: node.Height,
		})
	}
	return result, nil
}

// oracleAbductClusterEdges is abductClusterEdgesForOptimizationFixture of
// cluster_optimization_test.go.
func oracleAbductClusterEdges(cluster *layoutgraph.Cluster) {
	var abductions []*layoutgraph.EdgeAbduction
	for _, edge := range cluster.Graph.Edges {
		if edge.From.Cluster == cluster {
			abductions = append(abductions, &layoutgraph.EdgeAbduction{
				Edge: edge, OriginallyFrom: edge.From,
				CurrentFrom: cluster.Vessel, CurrentTo: edge.To,
			})
			edge.Reconnect(cluster.Vessel, false)
		}
		if edge.To.Cluster == cluster {
			abductions = append(abductions, &layoutgraph.EdgeAbduction{
				Edge: edge, OriginallyTo: edge.To,
				CurrentTo: cluster.Vessel, CurrentFrom: edge.From,
			})
			edge.Reconnect(cluster.Vessel, true)
		}
	}
	cluster.EdgeAbductions = abductions
}

// OracleRefinementNode is a node of a built refinement graph: its id, top-left
// corner, size and the id of its container (0 for the top level).
type OracleRefinementNode struct {
	ID        int64   `json:"id"`
	X         float64 `json:"x"`
	Y         float64 `json:"y"`
	Width     float64 `json:"width"`
	Height    float64 `json:"height"`
	Container int64   `json:"container"`
}

// OracleRefinementEdge is an edge by node ids (Connect, in order) and its route.
type OracleRefinementEdge struct {
	From   int64        `json:"from"`
	To     int64        `json:"to"`
	Points [][2]float64 `json:"points"`
}

// OracleRefinementInput is one built graph and the refinement stage to run on
// it: Dejitter, Swap, Align, Equidistance (after ComputeCellSize, as the
// pipeline's stage does), BalanceSymmetry or TransposeAll.
type OracleRefinementInput struct {
	Name  string                 `json:"name"`
	Why   string                 `json:"why"`
	Stage string                 `json:"stage"`
	Nodes []OracleRefinementNode `json:"nodes"`
	Edges []OracleRefinementEdge `json:"edges"`
}

// OracleRefinementResult is what the stage returned and left: its result
// ("true" or "false" for the stages that report a change, "" otherwise), every
// node in input order as x, y, width and height, every route in input order,
// and the units charged to the transaction guard.
type OracleRefinementResult struct {
	OracleRefinementInput
	Result string         `json:"result"`
	After  [][4]float64   `json:"after"`
	Routes [][][2]float64 `json:"routes"`
	Work   int64          `json:"work"`
}

// OracleRefinements runs each input twelve times and fails when the runs do
// not agree: a result that depends on Go's map order is no evidence (D780).
func OracleRefinements(inputs []OracleRefinementInput) ([]OracleRefinementResult, error) {
	var results []OracleRefinementResult
	for _, input := range inputs {
		first, err := oracleRefinement(input)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", input.Name, err)
		}
		for range 11 {
			again, err := oracleRefinement(input)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", input.Name, err)
			}
			if !reflect.DeepEqual(first, again) {
				return nil, fmt.Errorf("%s: Go's result depends on map order", input.Name)
			}
		}
		results = append(results, first)
	}
	return results, nil
}

func oracleRefinement(input OracleRefinementInput) (OracleRefinementResult, error) {
	graph := layoutgraph.NewGraph()
	byID := map[int64]*layoutgraph.Node{}
	var nodes []*layoutgraph.Node
	for _, n := range input.Nodes {
		node := layoutgraph.NewNode(n.ID, n.Width, n.Height)
		node.TopLeft = geo.NewPoint(n.X, n.Y)
		byID[n.ID] = node
		nodes = append(nodes, node)
		graph.AddNewNodeToContainer(byID[n.Container], node)
	}
	var edges []*layoutgraph.Edge
	for _, e := range input.Edges {
		edge := graph.Connect(byID[e.From], byID[e.To])
		// A route's capacity is its length: Go charges a snapshot per slot of
		// capacity, the port per point (D777), and a built route has no spare.
		edge.Points = make([]*geo.Point, 0, len(e.Points))
		for _, p := range e.Points {
			edge.Points = append(edge.Points, geo.NewPoint(p[0], p[1]))
		}
		edges = append(edges, edge)
	}
	ctx, guard, err := layoutgraph.EnsureTransactionWorkGuard(context.Background(), "OracleRefinement")
	if err != nil {
		return OracleRefinementResult{}, err
	}
	result := OracleRefinementResult{OracleRefinementInput: input}
	var changed bool
	switch input.Stage {
	case "Dejitter":
		changed, err = Dejitter(ctx, graph)
		result.Result = fmt.Sprint(changed)
	case "Swap":
		err = Swap(ctx, graph)
	case "Align":
		err = Align(ctx, graph)
	case "Equidistance":
		graph.ComputeCellSize()
		changed, err = Equidistance(ctx, graph)
		result.Result = fmt.Sprint(changed)
	case "BalanceSymmetry":
		err = BalanceSymmetry(ctx, graph)
	case "TransposeAll":
		err = TransposeAll(ctx, graph)
	default:
		return OracleRefinementResult{}, fmt.Errorf("unknown stage %q", input.Stage)
	}
	if err != nil {
		return OracleRefinementResult{}, err
	}
	result.Work = guard.Used()
	for _, node := range nodes {
		result.After = append(result.After, [4]float64{node.TopLeft.X, node.TopLeft.Y, node.Width, node.Height})
	}
	for _, edge := range edges {
		route := [][2]float64{}
		for _, p := range edge.Points {
			route = append(route, [2]float64{p.X, p.Y})
		}
		result.Routes = append(result.Routes, route)
	}
	return result, nil
}
