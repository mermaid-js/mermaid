// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/adapter.go), Copyright 2022 Terrastruct Inc.

// cspell:ignore seedgraph
// The Mermaid adapter's in pass: one walk that turns a `LayoutGraph` into TALA's graph. It
// stands where D2's `translateGraph` (d2 d2layouts/d2talalayout/adapter.go, d2 411e9ce52)
// stands, and follows it where the two inputs have the same thing: an edge with its arrow at
// the source only is turned round, an edge's minimum size comes from its label, a pinned node
// gets `FixedTopLeft`. It is not a port of that file: D2's records do not exist here.
//
// String ids end here. A node, group or edge is known inside the engine by a dense integer:
// node `i` is `i + 1`, group `j` is `nodes.length + j + 1`, and edge `k` is `k + 1` (edges
// have their own numbering in TALA). The out pass reads the same arrays back.

import type { Dir, LayoutEdge, LayoutGraph, Size } from '@mermaid-js/core/layout';
import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { UNSET } from '../label/position.ts';
import { NO_ARROWHEAD, TRIANGLE_ARROWHEAD } from '../layoutgraph/edge-style.ts';
import { labelMinDimensions } from '../layoutgraph/edge.ts';
import { addNewNodeToContainer, connect, newGraph } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import { newNode, setShape } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_EDGES, MAX_ENGINE_NODES } from '../limits/work.ts';
import { talaShape } from './shapes.ts';

/** The LayoutGraph could not be given to TALA. The plugin reports it and uses `layered`. */
export class TalaInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TalaInputError';
  }
}

/** TALA's input and what the out pass needs to read a result back. */
export interface TalaInput {
  readonly graph: Graph;
  /** The source the input was made from; the out pass reads ids and sizes from it. */
  readonly source: LayoutGraph;
}

const DIRECTIONS: Readonly<Record<Dir, Orientation>> = {
  TB: Orientation.Bottom,
  BT: Orientation.Top,
  LR: Orientation.Right,
  RL: Orientation.Left,
};

/**
 * TALA's sizes are whole numbers: D2 measures nodes and labels in whole pixels. A measured
 * size is rounded up.
 */
const whole = (size: number): number => Math.ceil(size);

function labelOf(size: Size | undefined): Label | undefined {
  if (size === undefined) return undefined;
  return {
    text: '',
    position: UNSET,
    width: whole(size.width),
    height: whole(size.height),
    positionFixed: false,
  };
}

function checkSize(source: LayoutGraph): void {
  const nodes = source.nodes.length + source.groups.length;
  if (nodes > MAX_ENGINE_NODES) {
    throw new TalaInputError(
      `${nodes} nodes and groups exceed TALA's limit of ${MAX_ENGINE_NODES}`
    );
  }
  if (source.edges.length > MAX_ENGINE_EDGES) {
    throw new TalaInputError(
      `${source.edges.length} edges exceed TALA's limit of ${MAX_ENGINE_EDGES}`
    );
  }
}

/** `v` without the float error of a sum (an ulp), to 1e-6. */
const exactly = (v: number): number => Math.round(v * 1e6) / 1e6;

/** One TALA node for each node and group, by string id. Only the in pass keeps this map. */
function makeNodes(source: LayoutGraph): Map<string, Node> {
  const byId = new Map<string, Node>();
  for (const [index, n] of source.nodes.entries()) {
    const node = newNode(index + 1, whole(n.width), whole(n.height));
    node.d2Id = n.id;
    setShape(node, talaShape(n.shape));
    if (n.pin !== undefined) {
      // `pin` is the centre (D784); TALA pins the top-left corner. Centre minus half the
      // measured size is the corner the author wrote up to an ulp (`120` comes back as
      // `120.00000000000001`), so it is cleaned to 1e-6, as D2 hands TALA whole numbers.
      node.fixedTopLeft = newPoint(exactly(n.pin.x - n.width / 2), exactly(n.pin.y - n.height / 2));
    }
    byId.set(n.id, node);
  }
  for (const [index, g] of source.groups.entries()) {
    if (byId.has(g.id)) throw new TalaInputError(`"${g.id}" is both a node and a group`);
    const node = newNode(
      source.nodes.length + index + 1,
      whole(g.title?.width ?? 0),
      whole(g.title?.height ?? 0)
    );
    node.d2Id = g.id;
    node.label = labelOf(g.title);
    byId.set(g.id, node);
  }
  return byId;
}

function checkGroupTree(source: LayoutGraph): void {
  const parent = new Map(source.groups.map((g) => [g.id, g.parent]));
  for (const g of source.groups) {
    const seen = new Set<string>([g.id]);
    for (let up = g.parent; up !== undefined; up = parent.get(up)) {
      if (seen.has(up)) throw new TalaInputError(`group "${g.id}" is inside itself`);
      seen.add(up);
    }
  }
}

/** Whether `id` is `ancestor` or sits somewhere inside it. */
function within(
  parents: ReadonlyMap<string, string | undefined>,
  id: string,
  ancestor: string
): boolean {
  for (let at: string | undefined = id; at !== undefined; at = parents.get(at)) {
    if (at === ancestor) return true;
  }
  return false;
}

/**
 * The node an end is drawn to: the node, or, for an end that meets the border of the group its
 * node sits in (`LayoutEdge.border`, architecture's `{group}`), that group. D2 joins containers
 * the same way. The other end inside the group keeps the node, as there is no border to meet.
 */
function endNode(
  byId: ReadonlyMap<string, Node>,
  parents: ReadonlyMap<string, string | undefined>,
  id: string,
  other: string,
  border: boolean | undefined
): Node | undefined {
  const group = border === true ? parents.get(id) : undefined;
  if (group === undefined || !byId.has(group) || within(parents, other, group)) {
    return byId.get(id);
  }
  return byId.get(group);
}

function addEdge(
  graph: Graph,
  byId: ReadonlyMap<string, Node>,
  parents: ReadonlyMap<string, string | undefined>,
  e: LayoutEdge,
  id: number
): void {
  let from = endNode(byId, parents, e.source, e.target, e.border?.source);
  let to = endNode(byId, parents, e.target, e.source, e.border?.target);
  if (from === undefined || to === undefined) {
    throw new TalaInputError(
      `edge "${e.id}" joins "${e.source}" and "${e.target}", one of which is not in the graph`
    );
  }
  const heads = e.heads ?? { source: false, target: true };
  // As D2's adapter: an arrow at the source only is laid out the other way round.
  const reversed = heads.source && !heads.target;
  let sourceLabel = labelOf(e.startLabel);
  let targetLabel = labelOf(e.endLabel);
  if (reversed) {
    [from, to] = [to, from];
    [sourceLabel, targetLabel] = [targetLabel, sourceLabel];
  }
  const edge = connect(graph, from, to);
  edge.id = id;
  edge.d2Id = e.id;
  edge.reversedForLayout = reversed;
  const arrow = (head: boolean): string => (head ? TRIANGLE_ARROWHEAD : NO_ARROWHEAD);
  edge.sourceArrowhead = arrow(reversed ? heads.target : heads.source);
  edge.targetArrowhead = arrow(reversed ? heads.source : heads.target);
  edge.sourceArrowheadLabel = sourceLabel;
  edge.targetArrowheadLabel = targetLabel;
  edge.label = labelOf(e.label);
  const room = labelMinDimensions(edge, whole(e.label?.width ?? 0), whole(e.label?.height ?? 0));
  edge.minWidth = room.minWidth;
  edge.minHeight = room.minHeight;
}

/**
 * Go's `hasPlainTextLoop` (`seedgraph.go`): a lone text node with one self-loop that has an arrow
 * at one end and nothing else. Go also asks that the text is plain and the node and the edge
 * carry no style, class, link, tooltip, icon or authored size; the `LayoutGraph` has none of
 * those, and a pin stands for D2's `top` and `left` (D785).
 */
function hasPlainTextLoop(source: LayoutGraph): boolean {
  const [node] = source.nodes;
  const [edge] = source.edges;
  if (source.nodes.length !== 1 || source.groups.length !== 0 || source.edges.length !== 1)
    return false;
  if (node === undefined || edge === undefined) return false;
  const heads = edge.heads ?? { source: false, target: true };
  return (
    talaShape(node.shape) === 'Text' &&
    node.width > 0 &&
    node.pin === undefined &&
    edge.source === node.id &&
    edge.target === node.id &&
    heads.source !== heads.target &&
    edge.label === undefined &&
    edge.startLabel === undefined &&
    edge.endLabel === undefined
  );
}

/**
 * The in pass: TALA's graph for `source`, built in one walk over its nodes, groups and edges.
 * It measures nothing and serializes nothing.
 */
export function toTala(source: LayoutGraph): TalaInput {
  checkSize(source);
  checkGroupTree(source);
  const graph = newGraph();
  const byId = makeNodes(source);
  graph.directions.set(undefined, DIRECTIONS[source.direction]);
  const container = (parent: string | undefined, id: string): Node | undefined => {
    if (parent === undefined) return undefined;
    const found = byId.get(parent);
    if (found === undefined)
      throw new TalaInputError(`"${id}" sits in "${parent}", which is not in the graph`);
    return found;
  };
  for (const n of source.nodes) {
    addNewNodeToContainer(graph, container(n.parent, n.id), byId.get(n.id) as Node);
  }
  for (const g of source.groups) {
    const node = byId.get(g.id) as Node;
    addNewNodeToContainer(graph, container(g.parent, g.id), node);
    if (g.direction !== undefined) graph.directions.set(node, DIRECTIONS[g.direction]);
  }
  const parents = new Map<string, string | undefined>([
    ...source.nodes.map((n): [string, string | undefined] => [n.id, n.parent]),
    ...source.groups.map((g): [string, string | undefined] => [g.id, g.parent]),
  ]);
  for (const [index, e] of source.edges.entries()) addEdge(graph, byId, parents, e, index + 1);
  if (hasPlainTextLoop(source)) {
    // As Go's `newSeedInput`: a lone text label with one loop needs no competing ports, so its
    // measured size is its desired size on every seed.
    const n = graph.nodes[0] as Node;
    n.desiredWidth = n.width;
    n.desiredHeight = n.height;
  }
  return { graph, source };
}
