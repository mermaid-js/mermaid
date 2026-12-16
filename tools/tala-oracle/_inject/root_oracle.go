// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported in part from TALA (d2 d2layouts/d2talalayout/sibling_order.go),
// Copyright 2022 Terrastruct Inc.

package d2talalayout

// Added to TALA's root package by tools/tala-oracle (#1480): OracleMermaidLayout runs D2's
// Layout (layout.go) on a graph the Mermaid adapter wrote, as far as the Mermaid plugin runs
// it, and returns the graph Layout would apply. Layout itself takes a D2 graph; here the
// seed input is the adapter's graph JSON, and the three places where Layout reads D2's records
// read what the adapter put on TALA's (D785):
//
//   - supportsRouteRefinements keeps its size rule (1 to 256 edges, at most 256 nodes). Its
//     style rule reads D2 styles that Mermaid does not put on TALA's records.
//   - orderEquivalentBranchSlots walks the input's nodes in their order (the adapter writes
//     them in declaration order) where Go walks source.Objects, skips a container where Go
//     skips an object with children, and takes an edge's ReversedForLayout for Go's
//     SrcArrow && !DstArrow. Nothing else of the D2 records is set by Mermaid.
//   - The whole-layout adjustments (tightenPinnedNear to considerCenteredBranches) do not
//     run: D785 says why each one is not ported.
//
// Seeds run one after another (-tags scheduler.none), with D2's defaults unless seeds is set.

import (
	"cmp"
	"context"
	"fmt"
	"slices"

	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/engine"
	"github.com/d2lang/d2/d2layouts/d2talalayout/internal/layoutgraph"
	"github.com/d2lang/d2/lib/xsort"
)

// OracleMermaidLayout lays out graph, which it marks as the shared seed input, and returns the
// graph Layout would apply.
func OracleMermaidLayout(ctx context.Context, graph *layoutgraph.Graph, seeds []int64) (*layoutgraph.Graph, error) {
	graph.MarkSharedInput()
	input := seedInput{graph: graph}
	best, err := runLocalSeeds(ctx, input, seeds, 1)
	if err != nil {
		return nil, err
	}
	best, err = considerPlacementAxes(ctx, input, best)
	if err != nil {
		return nil, err
	}
	ordinary := best
	best, err = considerSeedCandidate(ctx, best, func() (seedResult, error) {
		candidate, err := engine.CompoundCandidate(ctx, best.graph)
		if err != nil {
			return seedResult{}, err
		}
		if candidate == best.graph {
			return best, nil
		}
		return evaluateSeedResult(ctx, input, candidate)
	})
	if err != nil {
		return nil, err
	}
	refineRoutes := len(graph.Edges) != 0 && len(graph.Edges) <= 256 && len(graph.Nodes) <= 256
	if best.graph != ordinary.graph {
		selected := best
		best, err = refineSeedResult(ctx, selected, func() (seedResult, error) {
			candidate, err := engine.PreserveCompoundRoutes(ctx, ordinary.graph, selected.graph)
			if err != nil {
				return seedResult{}, err
			}
			return evaluateSeedResult(ctx, input, candidate)
		})
		if err != nil {
			return nil, err
		}
	} else {
		best, err = considerCompactHierarchy(ctx, input, best)
		if err != nil {
			return nil, err
		}
		if refineRoutes {
			best, err = considerLoopClearance(ctx, input, best)
			if err != nil {
				return nil, err
			}
		}
	}
	oracleOrderBranchSlots(graph, best)
	if refineRoutes {
		if err := refineSelectedRoutes(ctx, best.graph); err != nil {
			return nil, err
		}
	}
	if best.graph == nil {
		return nil, fmt.Errorf("no TALA seed produced a layout")
	}
	return best.graph, nil
}

// oracleOrderBranchSlots is orderEquivalentBranchSlots (sibling_order.go) on the adapter's
// records, as the comment at the top of this file says. The loop over the groups is Go's own.
func oracleOrderBranchSlots(input *layoutgraph.Graph, result seedResult) {
	members := make(map[layoutgraph.EntityID]*layoutgraph.Node)
	for _, n := range result.graph.Nodes {
		if n.Hierarchy != nil {
			members[n.ID] = n
		}
	}
	if len(members) < 3 {
		return
	}
	presentation := make(map[layoutgraph.EntityID]branchEdgePresentation)
	for _, edge := range input.Edges {
		if edge.ReversedForLayout {
			presentation[edge.ID] = branchEdgePresentation{reversed: true}
		}
	}
	groups := make(map[branchSlotKey][]branchSlot)
	for _, declared := range input.Nodes {
		n := members[declared.ID]
		if n == nil || declared.IsContainer() {
			continue
		}
		key, slot, ok := equivalentBranchSlot(n, presentation)
		if ok {
			groups[key] = append(groups[key], slot)
		}
	}
	for _, peers := range groups {
		if len(peers) < 2 {
			continue
		}
		row, column := true, true
		for _, peer := range peers[1:] {
			row = row && peer.position.Y == peers[0].position.Y
			column = column && peer.position.X == peers[0].position.X
		}
		if !row && !column {
			continue
		}
		slots := slices.Clone(peers)
		xsort.StableFunc(slots, func(a, b branchSlot) int {
			if row {
				return cmp.Compare(a.position.X, b.position.X)
			}
			return cmp.Compare(a.position.Y, b.position.Y)
		})
		for i, peer := range peers {
			if peer.node == slots[i].node {
				continue
			}
			peer.node.TopLeft = slots[i].position
			for j, edge := range peer.edges {
				if edge != nil {
					edge.Points = slots[i].routes[j]
				}
			}
		}
	}
}
