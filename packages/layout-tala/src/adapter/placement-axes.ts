// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/placement_axes.go), Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/placement_axes.go (d2 411e9ce52):
// `considerPlacementAxes`, `parallelPortGap` and `preservesPortClearance`: at most one trial of
// the selected seed, which may give crowded ports room, turn a source container sideways in a
// horizontal flow, or follow each distinct direction once. Go's context checks are
// cancellation, which the port does not have.

import type { Point } from '../geo/point.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { isLoop } from '../layoutgraph/edge.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { EntityId } from '../layoutgraph/id.ts';
import { isImage } from '../layoutgraph/labeling-access.ts';
import { adjacent, isTable } from '../layoutgraph/node-geometry.ts';
import { isClass } from '../layoutgraph/node-placement-access.ts';
import type { Node } from '../layoutgraph/node.ts';
import { sourcePort, targetPort } from '../layoutgraph/routing-access.ts';
import type { OrientationTrial } from '../layoutgraph/run-context.ts';
import { MAX_ENGINE_EDGES, MAX_GRAPH_SIZE, WorkGuard } from '../limits/work.ts';
import { SIDE_EDGE_SPACING } from '../placementcost/geometry.ts';
import { inspect } from '../quality/inspection.ts';
import { aspectRatio1, isRectangular } from '../shape/fit.ts';
import { sortFunc, sortOrdered } from '../xsort/index.ts';
import { preservesDrawingMeasures } from './compact-hierarchy.ts';
import { measureDirectionAgreement } from './direction-agreement.ts';
import type { DirectionAgreement } from './direction-agreement.ts';
import { evaluateSeedResult, layoutAttempt, refineSeedResult } from './seed-result.ts';
import type { SeedInput, SeedResult } from './seed-result.ts';

/** The nodes whose ports are crowded on a side that a free dimension could lengthen. */
interface PortDemand {
  readonly lengths: Map<EntityId, number>;
  readonly gaps: Map<EntityId, number>;
  readonly affected: Map<EntityId, Node>;
}

/** Whether `n` is an ordinary rectangle with one free dimension and at least two edges. */
function hasFreePortSide(n: Node): boolean {
  return !(
    (n.desiredHeight === undefined) === (n.desiredWidth === undefined) ||
    n.edges.length < 2 ||
    n.fixedTopLeft !== undefined ||
    !isRectangular(n.shape) ||
    aspectRatio1(n.shape) ||
    n.isContainer ||
    isTable(n) ||
    isClass(n) ||
    isImage(n) ||
    n.isInvisible
  );
}

function portDemand(graph: Graph): PortDemand {
  const demand: PortDemand = { lengths: new Map(), gaps: new Map(), affected: new Map() };
  for (const n of graph.nodes) {
    if (!hasFreePortSide(n)) continue;
    const length = (n.edges.length + 1) * SIDE_EDGE_SPACING;
    const free = n.desiredHeight === undefined ? n.height : n.width;
    if (length <= free || length > MAX_GRAPH_SIZE) continue;
    const gap = parallelPortGap(n, true);
    if (gap === undefined || gap >= SIDE_EDGE_SPACING) continue;
    demand.lengths.set(n.id, length);
    demand.gaps.set(n.id, gap);
    const peer = adjacent(n, n.edges[0] as Edge);
    demand.affected.set(n.id, n);
    demand.affected.set(peer.id, peer);
  }
  return demand;
}

/** What the trial is compared with, beside the incumbent itself. */
interface AxesTrial {
  readonly input: SeedInput;
  readonly incumbent: SeedResult;
  readonly demand: PortDemand;
  readonly distinct: boolean;
  readonly beforeFlow: DirectionAgreement;
}

function widenedPortGap(demand: PortDemand, n: Node): boolean {
  const gap = demand.gaps.get(n.id);
  if (gap === undefined) return true;
  const after = parallelPortGap(n, false);
  return after !== undefined && after > gap;
}

function nodeRelievesPorts(demand: PortDemand, guard: WorkGuard, n: Node): boolean {
  const prior = demand.affected.get(n.id);
  if (prior === undefined) return true;
  return preservesPortClearance(guard, prior, n) && widenedPortGap(demand, n);
}

/** Whether the trial's graph keeps the clearance of every affected node's ports, and widens the crowded gaps. */
function relievesPorts(demand: PortDemand, graph: Graph): boolean {
  if (demand.affected.size === 0) return true;
  const guard = new WorkGuard('PortClearance', MAX_ENGINE_EDGES, graph.renderBudget);
  for (const n of graph.nodes) {
    if (!nodeRelievesPorts(demand, guard, n)) return false;
  }
  return true;
}

function runAxesTrial(t: AxesTrial): SeedResult {
  const { input, incumbent, demand, distinct } = t;
  const trial: OrientationTrial = {
    turnSources: incumbent.horizontalSource,
    sourceEligible: false,
    distinctDirections: distinct,
    directionEligible: false,
  };
  const graph = layoutAttempt(input, { seed: incumbent.seed, portLengths: demand.lengths }, trial);
  const candidate = evaluateSeedResult(input, graph);
  // Turning a source is optional. The whole drawing's area is kept, also when it holds several
  // source containers that are each compact.
  if (
    incumbent.horizontalSource &&
    (!trial.sourceEligible || candidate.score.area > incumbent.score.area)
  ) {
    return incumbent;
  }
  if (distinct) {
    const afterFlow = measureDirectionAgreement(graph);
    if (
      afterFlow.distinct <= t.beforeFlow.distinct ||
      afterFlow.all < t.beforeFlow.all ||
      candidate.score.area > incumbent.score.area
    ) {
      return incumbent;
    }
  }
  if (!relievesPorts(demand, graph)) return incumbent;
  if (!preservesDrawingMeasures(inspect(incumbent.graph), inspect(graph))) return incumbent;
  return { ...candidate, seed: incumbent.seed };
}

/**
 * Go's `considerPlacementAxes`: at most one trial of the selected seed, whatever the number of
 * ports and containers. It runs on a workspace of its own, so the winner stays whole.
 */
export function considerPlacementAxes(input: SeedInput, incumbent: SeedResult): SeedResult {
  const demand = portDemand(incumbent.graph);
  const crowded = demand.lengths.size !== 0;
  const distinct = incumbent.directionEligible && !incumbent.horizontalSource && !crowded;
  if (!incumbent.horizontalSource && !crowded && !distinct) return incumbent;
  const beforeFlow = distinct
    ? measureDirectionAgreement(incumbent.graph)
    : { all: 0, distinct: 0 };
  return refineSeedResult(incumbent, () =>
    runAxesTrial({ input, incumbent, demand, distinct, beforeFlow })
  );
}

const NEAR = 1e-6;

function portPoint(n: Node, e: Edge): Point {
  return (e.to === n ? targetPort(e) : sourcePort(e)) as Point;
}

function axisEnabled(freeFacesOnly: boolean, desired: number | undefined): boolean {
  return !freeFacesOnly || desired !== undefined;
}

function addPortToAxisFaces(
  negFace: number[],
  posFace: number[],
  coord: number,
  otherCoord: number,
  origin: number,
  size: number
): void {
  if (Math.abs(coord - origin) < NEAR) negFace.push(otherCoord);
  else if (Math.abs(coord - (origin + size)) < NEAR) posFace.push(otherCoord);
}

/** The port of `e` at `n` onto the face of `n` it lies on, among the faces `freeFacesOnly` leaves. */
function addPortToFace(faces: number[][], n: Node, e: Edge, freeFacesOnly: boolean): void {
  const p = portPoint(n, e);
  const tl = n.topLeft as Point;
  if (axisEnabled(freeFacesOnly, n.desiredWidth)) {
    addPortToAxisFaces(faces[0] as number[], faces[1] as number[], p.x, p.y, tl.x, n.width);
  }
  if (axisEnabled(freeFacesOnly, n.desiredHeight)) {
    addPortToAxisFaces(faces[2] as number[], faces[3] as number[], p.y, p.x, tl.y, n.height);
  }
}

function isParallelPeerEdge(n: Node, e: Edge, peer: Node): boolean {
  return !e.isInvisible && !isLoop(e) && adjacent(n, e) === peer && e.points.length >= 2;
}

function smallestFaceGap(faces: readonly number[][]): number {
  let gap = SIDE_EDGE_SPACING;
  for (const coords of faces) {
    sortOrdered(coords);
    for (let i = 1; i < coords.length; i++) {
      gap = Math.min(gap, (coords[i] as number) - (coords[i - 1] as number));
    }
  }
  return gap;
}

/**
 * Go's `parallelPortGap`: the smallest distance between two ports on one face of `n`, for a
 * bundle of parallel edges to one peer; `undefined` (Go's `false`) for anything else. A free
 * dimension can spread ports only on its two faces; with `freeFacesOnly` unset, a crowded face
 * may also get the ports that routing sent round a corner.
 */
export function parallelPortGap(n: Node, freeFacesOnly: boolean): number | undefined {
  if (n.edges.length < 2) return undefined;
  const faces: number[][] = [[], [], [], []];
  const peer = adjacent(n, n.edges[0] as Edge);
  for (const e of n.edges) {
    if (!isParallelPeerEdge(n, e, peer)) return undefined;
    addPortToFace(faces, n, e, freeFacesOnly);
  }
  return smallestFaceGap(faces);
}

interface Endpoint {
  readonly old: Point;
  readonly current: Point;
}

/** The ends of the visible edges at `after`, each with where it was; `undefined` when one has no route. */
function endpointsOf(before: Node, after: Node): Endpoint[] | undefined {
  const prior = new Map<EntityId, Edge>();
  for (const e of before.edges) prior.set(e.id, e);
  const ends: Endpoint[] = [];
  for (const e of after.edges) {
    if (e.isInvisible) continue;
    const old = prior.get(e.id);
    if (old === undefined || old.points.length < 2 || e.points.length < 2) return undefined;
    if (e.from === after) {
      ends.push({ old: sourcePort(old) as Point, current: sourcePort(e) as Point });
    }
    if (e.to === after) {
      ends.push({ old: targetPort(old) as Point, current: targetPort(e) as Point });
    }
  }
  return ends;
}

/**
 * Go's `preservesPortClearance`: no pair of ends at the node came closer than it was, inside
 * the wanted spacing. Each pair is held against its own earlier distance, so an overlap that
 * was there cannot hide a new one. The distance is Euclidean: neighbouring faces, curved
 * shapes and both ends of a loop count.
 */
export function preservesPortClearance(guard: WorkGuard, before: Node, after: Node): boolean {
  guard.add(before.edges.length + after.edges.length);
  const ends = endpointsOf(before, after);
  if (ends === undefined) return false;
  // Pairs outside the wanted spacing have room. Sorted by the new x, only a narrow strip is
  // compared.
  const spacing = SIDE_EDGE_SPACING;
  sortFunc(ends, (a, b) => {
    if (a.current.x < b.current.x) return -1;
    return a.current.x > b.current.x ? 1 : 0;
  });
  for (let i = 0; i < ends.length; i++) {
    const a = ends[i] as Endpoint;
    for (let j = i + 1; j < ends.length; j++) {
      const b = ends[j] as Endpoint;
      let dx = b.current.x - a.current.x;
      if (dx >= spacing) break;
      guard.step();
      let dy = b.current.y - a.current.y;
      const next = dx * dx + dy * dy;
      if (next >= spacing * spacing) continue;
      dx = b.old.x - a.old.x;
      dy = b.old.y - a.old.y;
      if (next + 1e-8 < dx * dx + dy * dy) return false;
    }
  }
  return true;
}
