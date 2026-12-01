// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/direction_agreement.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/direction_agreement.go (d2 411e9ce52):
// `measureDirectionAgreement`, how far a finished drawing's edges follow the directions the
// author gave.

import { isVertical } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { direction as graphDirection } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { center } from '../layoutgraph/node-geometry.ts';
import { NodePairs } from '../layoutgraph/node-pairs.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_EDGES, WorkGuard } from '../limits/work.ts';

/** Go's `directionAgreement`: forward minus backward relations, of all edges and of each pair once. */
export interface DirectionAgreement {
  all: number;
  distinct: number;
}

/** Go's `cmp.Compare` on two coordinates. */
const compare = (a: number, b: number): number => {
  if (a < b) return -1;
  return a > b ? 1 : 0;
};

/**
 * One edge's vote: 1 when it runs with the direction of the container both its ends sit in, -1
 * against it, 0 across it; `undefined` for an edge that has no say (no direction of its own,
 * invisible, a loop, between containers, or in a container without a direction).
 */
function directionVote(
  graph: Graph,
  edge: Edge
): { from: Node; to: Node; vote: number } | undefined {
  const ends = directedEndpoints(edge);
  if (ends === undefined || edge.isInvisible) return undefined;
  const { from, to } = ends;
  if (from === to || from.container !== to.container) return undefined;
  const direction = graphDirection(graph, from.container);
  if (direction === Orientation.NONE) return undefined;
  const a = center(from);
  const b = center(to);
  const vote = isVertical(direction) ? compare(b.y, a.y) : compare(b.x, a.x);
  const backwards = direction === Orientation.Left || direction === Orientation.Top;
  return { from, to, vote: backwards ? -vote : vote };
}

/**
 * Go's `measureDirectionAgreement`: counts forward minus backward relations by the centres of
 * the finished drawing. Each container with a direction of its own has its own axis.
 */
export function measureDirectionAgreement(graph: Graph): DirectionAgreement {
  const score: DirectionAgreement = { all: 0, distinct: 0 };
  if (graph.directions.size === 0 || graph.edges.length < 3) return score;
  const guard = new WorkGuard('DirectionAgreement', MAX_ENGINE_EDGES, graph.renderBudget);
  const seen = new NodePairs();
  for (const edge of graph.edges) {
    guard.step();
    const voted = directionVote(graph, edge);
    if (voted === undefined) continue;
    score.all += voted.vote;
    if (seen.add(voted.from, voted.to)) score.distinct += voted.vote;
  }
  return score;
}
