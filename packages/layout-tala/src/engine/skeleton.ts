// Not from TALA. The stand-in layout of the walking skeleton (#1466): while the pipeline's
// stages pass through, it gives every node a place and every edge a route, so that
// `layout: tala` draws something valid. `engine/layout.ts` calls it only while a stage is
// unported. #1479 deletes this file when the last stage is in.
//
// It reads and writes TALA's graph only, as a stage does: rows and columns by each
// container's direction, containers around their children, straight routes between borders.

import { Orientation } from '../geo/orientation.ts';
import { newPoint } from '../geo/point.ts';
import { pointAtDistance, routeLength } from '../geo/route.ts';
import type { Point } from '../geo/point.ts';
import { PADDING, positionFromString } from '../label/position.ts';
import type { Edge } from '../layoutgraph/edge.ts';
import { direction } from '../layoutgraph/graph.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { Label } from '../layoutgraph/label.ts';
import type { Node } from '../layoutgraph/node.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';

/** Room between two siblings, before the room their edge labels take. */
const GAP = 40;
/** Room between a container's border and its children. */
const INSET = 20;
/** How far a self-loop reaches out of its node, at least. */
const LOOP_REACH = 20;
/** Steps in which an edge label looks along its route for a spot clear of the nodes. */
const LABEL_STEPS = 40;

interface Flow {
  readonly horizontal: boolean;
  readonly reversed: boolean;
}

const FLOWS = new Map<Orientation, Flow>([
  [Orientation.Bottom, { horizontal: false, reversed: false }],
  [Orientation.Top, { horizontal: false, reversed: true }],
  [Orientation.Right, { horizontal: true, reversed: false }],
  [Orientation.Left, { horizontal: true, reversed: true }],
]);

function flowOf(graph: Graph, container: Node | undefined, inherited: Flow): Flow {
  return FLOWS.get(direction(graph, container)) ?? inherited;
}

/** The room edge labels need between two siblings, along each axis. */
function labelRoom(graph: Graph): { across: number; down: number } {
  let across = 0;
  let down = 0;
  for (const edge of graph.edges) {
    across = Math.max(across, edge.minWidth);
    down = Math.max(down, edge.minHeight);
  }
  return { across, down };
}

interface Skeleton {
  readonly graph: Graph;
  readonly ctx: RunContext;
  readonly room: { across: number; down: number };
  /** The size of each container's children together, without its inset. */
  readonly content: Map<Node | undefined, { width: number; height: number }>;
  readonly flows: Map<Node | undefined, Flow>;
}

const titleRoom = (node: Node): number =>
  node.label === undefined ? 0 : node.label.height + PADDING;

/** Sizes every container from the inside out. */
function measure(s: Skeleton, container: Node | undefined, inherited: Flow): void {
  const flow = flowOf(s.graph, container, inherited);
  s.flows.set(container, flow);
  const gap = GAP + (flow.horizontal ? s.room.across : s.room.down);
  let along = 0;
  let across = 0;
  const children = s.graph.containers.get(container) ?? [];
  for (const child of children) {
    s.ctx.transactionWork.step();
    if (child.isContainer) measure(s, child, flow);
    along += flow.horizontal ? child.width : child.height;
    across = Math.max(across, flow.horizontal ? child.height : child.width);
  }
  along += gap * Math.max(0, children.length - 1);
  const content = flow.horizontal
    ? { width: along, height: across }
    : { width: across, height: along };
  s.content.set(container, content);
  if (container === undefined) return;
  const labelWidth = container.label === undefined ? 0 : container.label.width + 2 * PADDING;
  container.width = Math.max(content.width, labelWidth) + 2 * INSET;
  container.height = content.height + 2 * INSET + titleRoom(container);
}

/** Places the children of `container`, whose content starts at `origin`. */
function place(s: Skeleton, container: Node | undefined, origin: Point): void {
  const flow = s.flows.get(container) as Flow;
  const content = s.content.get(container) as { width: number; height: number };
  const gap = GAP + (flow.horizontal ? s.room.across : s.room.down);
  const children = [...(s.graph.containers.get(container) ?? [])];
  if (flow.reversed) children.reverse();
  let offset = 0;
  for (const child of children) {
    child.topLeft = flow.horizontal
      ? newPoint(origin.x + offset, origin.y + (content.height - child.height) / 2)
      : newPoint(origin.x + (content.width - child.width) / 2, origin.y + offset);
    offset += (flow.horizontal ? child.width : child.height) + gap;
    if (!child.isContainer) continue;
    const inner = s.content.get(child) as { width: number; height: number };
    place(
      s,
      child,
      newPoint(
        child.topLeft.x + (child.width - inner.width) / 2,
        child.topLeft.y + INSET + titleRoom(child)
      )
    );
  }
}

const centre = (node: Node): Point => {
  const at = node.topLeft as Point;
  return newPoint(at.x + node.width / 2, at.y + node.height / 2);
};

/** Where the ray from the centre of `node` toward `to` leaves the node's box. */
function exit(node: Node, to: Point): Point {
  const c = centre(node);
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  if (dx === 0 && dy === 0) return newPoint(c.x, c.y - node.height / 2);
  const tx = dx === 0 ? Infinity : node.width / 2 / Math.abs(dx);
  const ty = dy === 0 ? Infinity : node.height / 2 / Math.abs(dy);
  const t = Math.min(tx, ty);
  return newPoint(c.x + dx * t, c.y + dy * t);
}

function loopRoute(node: Node, label: Label | undefined): Point[] {
  const at = node.topLeft as Point;
  const right = at.x + node.width;
  // The label sits on the loop's far side, so the loop reaches out past half of it.
  const reach = Math.max(LOOP_REACH, label === undefined ? 0 : label.width / 2 + PADDING);
  const top = at.y + node.height / 4;
  const bottom = at.y + (3 * node.height) / 4;
  return [
    newPoint(right, top),
    newPoint(right + reach, top),
    newPoint(right + reach, bottom),
    newPoint(right, bottom),
  ];
}

const contains = (outer: Node, inner: Node): boolean => {
  for (let up = inner.container; up !== undefined; up = up.container) {
    if (up === outer) return true;
  }
  return false;
};

/**
 * Between a container and a node inside it: from the middle of the node's top straight up to
 * the container's top. The first point is on `inner`.
 */
function insideRoute(outer: Node, inner: Node): Point[] {
  const x = centre(inner).x;
  return [newPoint(x, (inner.topLeft as Point).y), newPoint(x, (outer.topLeft as Point).y)];
}

function route(edge: Edge): Point[] {
  const { from, to } = edge;
  if (from === to) return loopRoute(from, edge.label);
  if (contains(from, to)) return insideRoute(from, to).reverse();
  if (contains(to, from)) return insideRoute(to, from);
  return [exit(from, centre(to)), exit(to, centre(from))];
}

function clearOfNodes(graph: Graph, at: Point, width: number, height: number): boolean {
  return graph.nodes.every((node) => {
    if (node.isContainer || node.topLeft === undefined) return true;
    return (
      at.x + width / 2 <= node.topLeft.x ||
      at.x - width / 2 >= node.topLeft.x + node.width ||
      at.y + height / 2 <= node.topLeft.y ||
      at.y - height / 2 >= node.topLeft.y + node.height
    );
  });
}

/** The fraction of the route at which the edge's label is clear of the nodes, if any is. */
function labelFraction(graph: Graph, edge: Edge): number {
  if (edge.label === undefined) return 0;
  for (let step = 0; step <= LABEL_STEPS; step++) {
    // 0.5, then alternately a step toward each end.
    const offset = Math.ceil(step / 2) / (LABEL_STEPS + 2);
    const fraction = 0.5 + (step % 2 === 0 ? offset : -offset);
    const at = pointAtDistance(edge.points, fraction * routeLength(edge.points)).point;
    if (clearOfNodes(graph, at, edge.label.width, edge.label.height)) return fraction;
  }
  return 0.5;
}

/**
 * Gives every node of `graph` a position and every edge a route and a label position. It
 * charges the run's work guard one unit for each node and edge, as a stage would.
 */
export function completeSkeleton(ctx: RunContext, graph: Graph): void {
  const skeleton: Skeleton = {
    graph,
    ctx,
    room: labelRoom(graph),
    content: new Map(),
    flows: new Map(),
  };
  measure(skeleton, undefined, { horizontal: false, reversed: false });
  place(skeleton, undefined, newPoint(0, 0));
  const unlockedMiddle = positionFromString('UNLOCKED_MIDDLE');
  for (const edge of graph.edges) {
    ctx.transactionWork.step();
    edge.points = route(edge);
    if (edge.label === undefined) continue;
    edge.label.position = unlockedMiddle;
    edge.labelPercentage = labelFraction(graph, edge);
  }
}
