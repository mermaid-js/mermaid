// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/grouping/step_paths.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/grouping/step_paths.go (d2 411e9ce52):
// `implicitStepTransition`, `stepPathCheck`, `stepNetwork` with `collect`, `paths` and
// `orderedPath`, `activeSequenceNodes`, `identifySequences` and `rightwardStepRow`. The step
// geometry checks of the same file are in step-geometry.ts.

import { Orientation } from '../geo/orientation.ts';
import { hasSourceArrow, hasTableColumn, hasTargetArrow } from '../layoutgraph/edge-arrows.ts';
import { EDGE_STYLE_KEYS, NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import type { Arrowhead } from '../layoutgraph/edge-style.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { direction } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import { compareEntityIds } from '../layoutgraph/id.ts';
import { adjacent, isContainerNode } from '../layoutgraph/node-geometry.ts';
import { hasArrowTo } from '../layoutgraph/node-placement-access.ts';
import { isSequenceStep } from '../layoutgraph/node-sequences.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isActiveSequence } from '../layoutgraph/sequence.ts';
import type { WorkGuard } from '../limits/work.ts';

/** Go's `stepPathCheck`: whether a found path of steps may become a sequence. */
export type StepPathCheck = (path: Node[], guard: WorkGuard) => boolean;

const ordinaryHead = (head: Arrowhead): boolean =>
  head === '' || head === NO_ARROWHEAD || head === TRIANGLE_ARROWHEAD;

/**
 * Go's `implicitStepTransition`: a fused row of Step shapes replaces each ordinary transition
 * with the right-pointing wedge. Everything else needs to remain an explicit edge.
 */
export function implicitStepTransition(e: Edge): boolean {
  return (
    !e.keepExplicit &&
    !isLoop(e) &&
    !e.isInvisible &&
    !e.isCurve &&
    !hasTableColumn(e) &&
    e.label === undefined &&
    e.sourceArrowheadLabel === undefined &&
    e.targetArrowheadLabel === undefined &&
    EDGE_STYLE_KEYS.every((key) => e.style[key] === undefined) &&
    ordinaryHead(e.sourceArrowhead) &&
    ordinaryHead(e.targetArrowhead) &&
    !(hasSourceArrow(e) && hasTargetArrow(e))
  );
}

/** Go's `activeSequenceNodes`: the graph's nodes, as a set. */
export function activeSequenceNodes(g: Graph, guard: WorkGuard): Set<Node> {
  const active = new Set<Node>();
  for (const n of g.nodes) {
    guard.step();
    active.add(n);
  }
  return active;
}

/** Go's `rightwardStepRow`: the step's container lays out to the right, or has no direction. */
export function rightwardStepRow(first: Node): boolean {
  const dir = direction(first.graph as Graph, first.container);
  return dir === Orientation.NONE || dir === Orientation.Right;
}

/** Go's `stepNetwork`: the transitions between the candidate steps of one container. */
class StepNetwork {
  readonly links = new Map<Node, Edge[]>();
  readonly parallel = new Set<Edge>();

  constructor(
    readonly checkPath: StepPathCheck,
    readonly guard: WorkGuard
  ) {}

  /** Go's `collect`: the steps reachable from `start`, across parallel edges unless `split`. */
  collect(start: Node, seen: Set<Node>, split: boolean): Node[] {
    const nodes = [start];
    seen.add(start);
    // The list grows as the walk goes; an array iterator sees what is appended.
    for (const node of nodes) {
      for (const e of this.links.get(node) ?? []) {
        this.guard.step();
        const next = adjacent(node, e);
        if (!seen.has(next) && !(split && this.parallel.has(e))) {
          seen.add(next);
          nodes.push(next);
        }
      }
    }
    return nodes;
  }

  /**
   * Go's `paths`: multiple edges can connect otherwise independent rows. Pack those rows only
   * if each forms a complete path and the multiple edges link different rows. The connecting
   * edges stay explicit.
   */
  paths(component: Node[]): Node[][] {
    if (component.length < 2) return [];
    if (this.parallel.size === 0) {
      const path = this.orderedPath(component);
      return path === undefined ? [] : [path];
    }
    const seen = new Set<Node>();
    const part = new Map<Node, number>();
    const paths: Node[][] = [];
    for (const node of component) {
      this.guard.step();
      if (seen.has(node)) continue;
      const path = this.orderedPath(this.collect(node, seen, true));
      if (path === undefined) return [];
      for (const member of path) part.set(member, paths.length);
      paths.push(path);
    }
    return this.parallelWithinOnePath(component, part) ? [] : paths;
  }

  /** The last check of Go's `paths`: a parallel edge joins two members of one path. */
  private parallelWithinOnePath(component: Node[], part: ReadonlyMap<Node, number>): boolean {
    for (const n of component) {
      for (const e of this.links.get(n) ?? []) {
        this.guard.step();
        // Go's map reads a missing node as part 0.
        if (this.parallel.has(e) && (part.get(e.from) ?? 0) === (part.get(e.to) ?? 0)) return true;
      }
    }
    return false;
  }

  /** Go's `orderedPath`: the group as one directed path of implicit transitions, if it is one. */
  orderedPath(group: Node[]): Node[] | undefined {
    const ends = this.pathEnds(group);
    if (ends?.length !== 2) return undefined;
    for (const start of ends) {
      const path = this.walk(start);
      if (path.length === group.length) {
        return this.checkPath(path, this.guard) ? path : undefined;
      }
    }
    return undefined;
  }

  /** The first half of Go's `orderedPath`: the group's two ends, or none. */
  private pathEnds(group: Node[]): Node[] | undefined {
    const ends: Node[] = [];
    for (const n of group) {
      let degree = 0;
      for (const e of this.links.get(n) ?? []) {
        this.guard.step();
        if (this.parallel.has(e)) continue;
        if (!implicitStepTransition(e)) return undefined;
        degree++;
      }
      if (degree === 1) ends.push(n);
      else if (degree !== 2) return undefined;
    }
    return ends;
  }

  /** The walk of Go's `orderedPath` from one end, against no arrow. */
  private walk(start: Node): Node[] {
    const path: Node[] = [];
    let previous: Edge | undefined;
    for (let n: Node | undefined = start; n !== undefined; ) {
      path.push(n);
      let next: Node | undefined;
      for (const e of this.links.get(n) ?? []) {
        this.guard.step();
        if (previous === e || this.parallel.has(e)) continue;
        if (!hasArrowTo(e, n)) {
          next = adjacent(n, e);
          previous = e;
        }
        break;
      }
      n = next;
    }
    return path;
  }
}

/** The steps among `nodes` that may join a new sequence. */
function candidateSteps(active: ReadonlySet<Node>, nodes: readonly Node[], guard: WorkGuard) {
  const steps: Node[] = [];
  for (const n of nodes) {
    guard.step();
    if (
      active.has(n) &&
      isSequenceStep(n) &&
      !n.isInvisible &&
      !isContainerNode(n) &&
      n.fixedTopLeft === undefined &&
      (n.sequence === undefined || isActiveSequence(n.sequence))
    ) {
      steps.push(n);
    }
  }
  return steps;
}

/** The step network of `steps`: their edges to one another, the parallel ones marked. */
function buildNetwork(steps: readonly Node[], guard: WorkGuard, checkPath: StepPathCheck) {
  const net = new StepNetwork(checkPath, guard);
  for (const n of steps) net.links.set(n, []);
  const first = new Map<string, Edge>();
  for (const n of steps) {
    for (const e of n.edges) {
      guard.step();
      if (!net.links.has(e.to) || e.from !== n) continue;
      net.links.get(n)?.push(e);
      net.links.get(e.to)?.push(e);
      const ascending = compareEntityIds(n.id, e.to.id) <= 0;
      const pair = ascending ? `${n.id}:${e.to.id}` : `${e.to.id}:${n.id}`;
      const prev = first.get(pair);
      if (prev === undefined) {
        first.set(pair, e);
      } else {
        net.parallel.add(prev);
        net.parallel.add(e);
      }
    }
  }
  return net;
}

/**
 * Go's `identifySequences`: the runs of steps among `nodes` (one container's children) that
 * `checkPath` accepts, each in flow order.
 */
export function identifySequences(
  active: ReadonlySet<Node>,
  nodes: readonly Node[],
  guard: WorkGuard,
  checkPath: StepPathCheck
): Node[][] {
  const steps = candidateSteps(active, nodes, guard);
  if (steps.length < 2 || !rightwardStepRow(steps[0] as Node)) return [];
  const net = buildNetwork(steps, guard, checkPath);
  const sequences: Node[][] = [];
  const seen = new Set<Node>();
  for (const seed of steps) {
    if (seen.has(seed)) continue;
    const component = net.collect(seed, seen, false);
    sequences.push(...net.paths(component));
  }
  return sequences;
}
