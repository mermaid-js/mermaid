// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length_session.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length_session.go
// (d2 411e9ce52): `EdgeLengthSession`.
//
// Go's session re-evaluates only the node terms that a move changed, and only for a context
// that can be cancelled; for any other context "every call runs the plain EdgeLength and
// GraphEdgeCrossings". The port has no such context (D775), so a session is the plain
// functions with Go's interface, and returns what Go's session returns. The graph's
// edge-length cache is looked up and stored as Go does. An incremental session can replace
// this class without changing a caller; see the package README.

import type { Graph } from '../layoutgraph/graph.ts';
import { edgeLength, graphEdgeCrossings } from './graph.ts';
import type { EdgeLengthOptions } from './edge-length.ts';

/**
 * Go's `EdgeLengthSession`: answers `edgeLength` and `graphEdgeCrossings` for one graph over
 * and over while a caller moves nodes, evaluates and moves them back (swap, equidistance and
 * similar trial loops). Between calls only node geometry, herd fence values and the graph's
 * edge-length cache may change.
 */
export class EdgeLengthSession {
  private graph: Graph | undefined;
  private readonly options: EdgeLengthOptions;

  constructor(graph: Graph, options: EdgeLengthOptions) {
    this.graph = graph;
    this.options = options;
  }

  /** Go's `EdgeLength`: `edgeLength(graph, options)` for the graph's present state. */
  edgeLength(): number {
    return edgeLength(this.open(), this.options);
  }

  /**
   * Go's `EdgeLengthBase`: `edgeLength` that also makes the present state the base later calls
   * compare against. With nothing to compare against, it is `edgeLength`.
   */
  edgeLengthBase(): number {
    return this.edgeLength();
  }

  /** Go's `GraphEdgeCrossings`: `graphEdgeCrossings(graph)` for the present state. */
  graphEdgeCrossings(): number {
    return graphEdgeCrossings(this.open());
  }

  /** Go's `Close`: releases the session's reference to the graph. */
  close(): void {
    this.graph = undefined;
  }

  private open(): Graph {
    if (this.graph === undefined) throw new Error('EdgeLength: session is closed');
    return this.graph;
  }
}

/** Go's `NewEdgeLengthSession`. */
export function newEdgeLengthSession(graph: Graph, options: EdgeLengthOptions): EdgeLengthSession {
  return new EdgeLengthSession(graph, options);
}
