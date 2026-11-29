// Ported from d2 d2layouts/d2talalayout/direction_agreement.go (d2 411e9ce52):
// `measureDirectionAgreement`, how far a finished drawing's edges follow the directions the
// author gave.

import { isVertical } from '../geo/orientation-methods.ts';
import { Orientation } from '../geo/orientation.ts';
import { directedEndpoints } from '../layoutgraph/edge-arrows.ts';
import { direction as graphDirection } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { center } from '../layoutgraph/node-geometry.ts';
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
 * Go's `measureDirectionAgreement`: counts forward minus backward relations by the centres of
 * the finished drawing. Each container with a direction of its own has its own axis.
 */
export function measureDirectionAgreement(graph: Graph): DirectionAgreement {
  const score: DirectionAgreement = { all: 0, distinct: 0 };
  if (graph.directions.size === 0 || graph.edges.length < 3) return score;
  const guard = new WorkGuard('DirectionAgreement', MAX_ENGINE_EDGES);
  const seen = new Map<Node, Set<Node>>();
  for (const edge of graph.edges) {
    guard.step();
    const ends = directedEndpoints(edge);
    if (ends === undefined || edge.isInvisible) continue;
    const { from, to } = ends;
    if (from === to || from.container !== to.container) continue;
    const direction = graphDirection(graph, from.container);
    if (direction === Orientation.NONE) continue;
    const a = center(from);
    const b = center(to);
    let vote = isVertical(direction) ? compare(b.y, a.y) : compare(b.x, a.x);
    if (direction === Orientation.Left || direction === Orientation.Top) vote = -vote;
    score.all += vote;
    let targets = seen.get(from);
    if (targets === undefined) {
      targets = new Set();
      seen.set(from, targets);
    }
    if (targets.has(to)) continue;
    targets.add(to);
    score.distinct += vote;
  }
  return score;
}
