// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/hierarchy/discovery.go and placement.go
// (d2 411e9ce52): the frame that `(*Discovery).assign` and `(Placement).place` share: a graph
// of one container's children with their edges abducted, split into components, and the
// deferred restore of the abductions, the split's owners and the graph references.

import type { EdgeAbduction } from '../layoutgraph/cluster.ts';
import { copyEntitiesFrom } from '../layoutgraph/graph-placement.ts';
import { addNodeUnchecked, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { abductEdges, restoreEdgeAbductions } from '../layoutgraph/layout-abductions.ts';
import { setGraphReference } from '../layoutgraph/node-fit-placement.ts';
import type { Node } from '../layoutgraph/node.ts';
import {
  restoreNodeGraphOwnershipJournal,
  splitSubgraphsTracked,
} from '../layoutgraph/subgraph-split.ts';
import type { NodeGraphOwnershipJournal } from '../layoutgraph/subgraph-split.ts';

/** One container's children, as a graph of their own. */
export interface ContainerScope {
  graph: Graph;
  children: Node[];
  /** The abductions not yet restored; a subgraph that restores some leaves the rest. */
  edgeAbductions: EdgeAbduction[] | undefined;
  journal: NodeGraphOwnershipJournal | undefined;
}

/** A graph of `root`'s children sharing `g`'s entities, with the edges abducted to them. */
export function openContainerScope(g: Graph, root: Node | undefined): ContainerScope {
  const graph = newGraph();
  copyEntitiesFrom(graph, g);
  const children = g.containers.get(root) ?? [];
  for (const child of children) addNodeUnchecked(graph, child);
  return {
    graph,
    children,
    edgeAbductions: abductEdges(g, root, graph),
    journal: undefined,
  };
}

/** The scope's components; nears join them only with `includeNears`. */
export function splitScope(scope: ContainerScope, includeNears: boolean): Graph[] {
  const split = splitSubgraphsTracked(
    scope.graph,
    { includeContainers: false, includeNears, traverseTrees: false },
    undefined
  );
  scope.journal = split.journal;
  return split.graphs;
}

/**
 * What Go does on leaving the scope, on success and on a throw alike: restores the abductions
 * on `g`, then the owner of every node the split moved (it follows nears outside the scope),
 * then points `g`'s nodes back at `g`.
 */
export function closeContainerScope(g: Graph, scope: ContainerScope): void {
  restoreEdgeAbductions(g, scope.edgeAbductions);
  if (scope.journal !== undefined) restoreNodeGraphOwnershipJournal(scope.journal);
  setGraphReference(g.nodes, g);
}
