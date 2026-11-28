// This file is not part of the oracle module. The oracle copies it into TALA's
// internal/placement package, so that it can reach the unexported
// optimizeClusterWithRollback. It changes no stage: it builds small graphs with
// one cluster each, the way TestFlipClustersGapReduce does, runs the cluster
// optimization of node placement on each, and gives back what it left.

package placement

import (
	"context"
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
