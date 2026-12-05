// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/placementcost/edge_length_scorer.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/placementcost/edge_length_scorer.go
// (d2 411e9ce52): `NodeEdgeLengthScorer`.
//
// Go's scorer has two speed-ups that run only for a context that can be cancelled: a sweep mode
// that filters each edge's obstacles once, and `ScoreUnlessAbove`, which stops as soon as the
// running sum compares above a bound. Both return the same value as the plain score, so the
// port has neither (D775: there is no cancellable context). `scoreUnlessAbove` therefore is
// `score`, and a sweep scorer is a scorer.

import type { Node } from '../layoutgraph/node.ts';
import { evaluateNodeEdgeLength, prepareNodeEdgeLength } from './edge-length.ts';
import type { EdgeLengthOptions, EdgePrep } from './edge-length.ts';

/**
 * Go's `NodeEdgeLengthScorer`: reuses a node's incident-edge topology during one candidate
 * sweep. Geometry is read from the live nodes on every `score`. The caller keeps edges,
 * abductions, container and cluster membership, labels and directions unchanged until `close`;
 * a scorer must not survive a topology-changing swap.
 */
export class NodeEdgeLengthScorer {
  private node: Node | undefined;
  private readonly options: EdgeLengthOptions;
  private prep: EdgePrep | undefined;

  constructor(node: Node, options: EdgeLengthOptions) {
    this.node = node;
    this.options = options;
  }

  /** Go's `Score`: the same value as `nodeEdgeLength` while the topology stays fixed. */
  score(): number {
    if (this.node === undefined) throw new Error('EdgeLength: scorer is closed');
    this.prep ??= prepareNodeEdgeLength(this.node, this.options);
    return evaluateNodeEdgeLength(this.node, this.options, this.prep);
  }

  /**
   * Go's `ScoreUnlessAbove`: `score` for a caller that discards the candidate when
   * `precisionCompare(score - offset, bound, PRECISION) === 1`. Go may then stop early and
   * return a partial sum; the caller decides the same either way. The port always returns the
   * full score.
   */
  scoreUnlessAbove(offset: number, bound: number): number {
    void offset;
    void bound;
    return this.score();
  }

  /** Go's `Close`: the scorer is unusable afterwards. Safe to call more than once. */
  close(): void {
    this.node = undefined;
    this.prep = undefined;
  }
}

/** Go's `NewNodeEdgeLengthScorer`. */
export function newNodeEdgeLengthScorer(
  node: Node,
  options: EdgeLengthOptions
): NodeEdgeLengthScorer {
  return new NodeEdgeLengthScorer(node, options);
}

/**
 * Go's `NewNodeEdgeLengthSweepScorer`: a scorer for a sweep that moves only `node` (with its
 * descendants) between `score` calls.
 */
export function newNodeEdgeLengthSweepScorer(
  node: Node,
  options: EdgeLengthOptions
): NodeEdgeLengthScorer {
  return new NodeEdgeLengthScorer(node, options);
}
