// The router works without labels (D532). On a tight bundle the anchoring pass can exhaust
// every candidate and leave a label at its original rank, far from its line (#9235).
import type { Box, Point } from '../types.ts';
import { EDGE_ROUTING } from './config.ts';
import { drawsItsBox, runsThrough } from './direction/edgeEndCrop.ts';
import { CORNER_CLEARANCE } from './direction/endpointClip.ts';
import {
  inflateRect,
  rectContainsRect,
  rectOfNodeBounds,
  rectsOverlap,
} from './direction/geometry.ts';
import { EPS } from './direction/terminalGeometry.ts';
import type { Edge, LayoutData, Node } from './layoutData.ts';

/** Work left to right, transposing vertical diagrams and reversing the points on return edges. */
const transpose = (r: Box): Box => ({ left: r.top, top: r.left, right: r.bottom, bottom: r.right });

/** Nothing else may occupy the rectangle swept by the new routes, including other labels. */
function clear(data: LayoutData, edges: Edge[], lane: Node, area: Box): boolean {
  const { start, end } = edges[0]!;
  const own = new Set(edges.map((e) => e.labelNodeId));
  const bounds = rectOfNodeBounds(lane);
  // fitLanesToRoutes can grow a lone lane in either direction, but cannot move a divider.
  if (!bounds || (data.laneOrder?.length !== 1 && !rectContainsRect(bounds, area))) return false;
  const padded = inflateRect(area, EDGE_ROUTING.EDGE_STROKE_WIDTH);
  for (const n of data.nodes) {
    if (n === lane || n.id === start || n.id === end || own.has(n.id)) continue;
    const box = rectOfNodeBounds(n);
    if (box && rectsOverlap(box, padded)) return false;
  }
  return !data.edges.some(
    (e) => !e.isLayoutOnly && !own.has(e.labelNodeId) && e.points && runsThrough(e.points, padded)
  );
}

/** The outer tracks leave farther from the gap, so the shorter routes nest inside them. */
function port(box: Box, fromOutside: number, count: number): number {
  const span = box.right - box.left - 2 * CORNER_CLEARANCE;
  return box.left + CORNER_CLEARANCE + (span * (fromOutside + 0.5)) / count;
}

/** Only route between aligned, rectangular nodes directly in the same lane. */
function endpoints(edges: Edge[], nodes: Map<string, Node>) {
  const source = nodes.get(edges[0]!.start)!;
  const target = nodes.get(edges[0]!.end)!;
  const lane = source.parentId && nodes.get(source.parentId);
  if (!lane || lane.parentId || target.parentId !== lane.id) return;
  if (!drawsItsBox(source) || !drawsItsBox(target)) return;
  const start = rectOfNodeBounds(source);
  const end = rectOfNodeBounds(target);
  if (start && end) return { lane, start, end };
}

function spread(data: LayoutData, edges: Edge[], nodes: Map<string, Node>): void {
  const pair = endpoints(edges, nodes);
  if (!pair) return;
  const vertical = data.direction === 'TB' || data.direction === 'BT';
  const orient = (box: Box) => (vertical ? transpose(box) : box);
  const point = (x: number, y: number): Point => (vertical ? { x: y, y: x } : { x, y });
  const src = orient(pair.start);
  const dst = orient(pair.end);
  const reverse = src.left > dst.left;
  const [a, b] = reverse ? [dst, src] : [src, dst];
  if (Math.abs(a.top + a.bottom - (b.top + b.bottom)) > EPS) return;
  if (Math.min(a.right - a.left, b.right - b.left) <= 2 * CORNER_CLEARANCE) return;

  const labels = edges.map((e) => nodes.get(e.labelNodeId!)!);
  const width = Math.max(...labels.map((n) => (vertical ? n.height : n.width) ?? 0));
  const height = Math.max(...labels.map((n) => (vertical ? n.width : n.height) ?? 0));
  const gap = EDGE_ROUTING.EDGE_GAP;
  if (b.left - a.right < width + 2 * EDGE_ROUTING.TERMINAL_HOP_CLEARANCE) return;
  const half = Math.floor(edges.length / 2);
  const mid = (a.right + b.left) / 2;
  const centre = (a.top + a.bottom) / 2;
  const pitch = Math.max(height + gap, EDGE_ROUTING.TERMINAL_HOP_CLEARANCE);
  const reach = Math.max(a.bottom, b.bottom) - centre + half * pitch;
  const area = {
    left: a.left,
    right: b.right,
    top: centre - reach - height / 2,
    bottom: centre + reach + height / 2,
  };
  if (!clear(data, edges, pair.lane, orient(area))) return;

  for (const [i, edge] of edges.entries()) {
    const index = Math.min(i, edges.length - 1 - i);
    // An odd bundle has one straight route between its two sets of nested turns.
    if (index === half) {
      const straight = [point(a.right, centre), point(b.left, centre)];
      edge.points = reverse ? straight.reverse() : straight;
      Object.assign(labels[i]!, point(mid, centre));
      continue;
    }
    const side = i < half ? 'top' : 'bottom';
    const y = centre + (i < half ? -1 : 1) * (reach - index * pitch);
    const left = port(a, index, half);
    const right = port(b, half - 1 - index, half);
    const route = [point(left, a[side]), point(left, y), point(right, y), point(right, b[side])];
    edge.points = reverse ? route.reverse() : route;
    Object.assign(labels[i]!, point(mid, y));
  }
}

export function spreadParallelLabels(data: LayoutData): void {
  const groups = new Map<string, Edge[]>();
  for (const edge of data.edges) {
    if (edge.isLayoutOnly || !edge.labelNodeId || edge.start === edge.end) continue;
    const key = JSON.stringify([edge.start, edge.end]);
    const group = groups.get(key);
    if (group) group.push(edge);
    else groups.set(key, [edge]);
  }
  const nodes = new Map(data.nodes.map((n) => [n.id, n]));
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const detached = group.some((e) => {
      const box = rectOfNodeBounds(nodes.get(e.labelNodeId!)!);
      return box && e.points && !runsThrough(e.points, box);
    });
    if (detached) spread(data, group, nodes);
  }
}
