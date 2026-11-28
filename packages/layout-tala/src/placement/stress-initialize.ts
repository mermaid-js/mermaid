// Ported from d2 d2layouts/d2talalayout/internal/placement/stress_initialize.go (d2 411e9ce52):
// `initializeByGraphDistance`, the starting arrangement of even seeds.
// cspell:ignore Warshall

import { newPoint } from '../geo/point.ts';
import type { Point } from '../geo/point.ts';
import { cos, hypot, pow, round, sin } from '../go-math/index.ts';
import type { Graph } from '../layoutgraph/graph.ts';
import type { RunContext } from '../layoutgraph/run-context.ts';
import { graphHasFixedNode } from '../layoutgraph/node-fit-placement.ts';

/** Go folds `.02/.7` at arbitrary precision: the double nearest 1/35. */
const ETA_RATIO = 1 / 35;

/** All-pairs graph distances (Floyd-Warshall); `undefined` when the graph is not connected. */
function graphDistances(graph: Graph): number[][] | undefined {
  const n = graph.nodes.length;
  const index = new Map(graph.nodes.map((node, i) => [node, i]));
  const d: number[][] = [];
  for (let i = 0; i < n; i++) {
    const row: number[] = [];
    for (let j = 0; j < n; j++) row.push(i === j ? 0 : Infinity);
    d.push(row);
  }
  for (const edge of graph.edges) {
    const i = index.get(edge.from);
    const j = index.get(edge.to);
    if (i !== undefined && j !== undefined && i !== j) {
      (d[i] as number[])[j] = 1;
      (d[j] as number[])[i] = 1;
    }
  }
  for (let k = 0; k < n; k++) {
    const rowK = d[k] as number[];
    for (let i = 0; i < n; i++) {
      const rowI = d[i] as number[];
      for (let j = 0; j < n; j++) {
        rowI[j] = Math.min(rowI[j] as number, (rowI[k] as number) + (rowK[j] as number));
      }
    }
  }
  for (const row of d) for (const value of row) if (value === Infinity) return undefined;
  return d;
}

/** The pairwise stress relaxation: 48 deterministic sweeps from a circle. */
function relax(d: number[][], n: number): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * i) / n;
    x.push(Math.sqrt(n) * cos(a));
    y.push(Math.sqrt(n) * sin(a));
  }
  for (let sweep = 0; sweep < 48; sweep++) {
    const eta = 0.7 * pow(ETA_RATIO, sweep / 47);
    for (let p = 0; p < n; p++) {
      const i = (p + sweep) % n;
      for (let q = p + 1; q < n; q++) {
        const j = (q + sweep) % n;
        let dx = (x[i] as number) - (x[j] as number);
        let dy = (y[i] as number) - (y[j] as number);
        let length = hypot(dx, dy);
        if (length < 1e-9) {
          dx = 1e-6;
          dy = 1e-6;
          length = Math.sqrt(2) * 1e-6;
        }
        const dij = (d[i] as number[])[j] as number;
        const mu = Math.min(1, eta / (dij * dij));
        const amount = (0.5 * mu * (length - dij)) / length;
        x[i] = (x[i] as number) - dx * amount;
        y[i] = (y[i] as number) - dy * amount;
        x[j] = (x[j] as number) + dx * amount;
        y[j] = (y[j] as number) + dy * amount;
      }
    }
  }
  return { x, y };
}

/** The free integer cell nearest (tx, ty), searched ring by ring. */
function nearestFreeCell(
  occupiedCells: Set<string>,
  tx: number,
  ty: number,
  n: number
): [number, number] {
  const cx = Math.trunc(round(tx));
  const cy = Math.trunc(round(ty));
  let best: [number, number] = [cx, cy];
  let cost = Infinity;
  // n bounds the radius needed to find an unused integer cell.
  for (let radius = 0; radius <= n; radius++) {
    for (let xx = cx - radius; xx <= cx + radius; xx++) {
      for (let yy = cy - radius; yy <= cy + radius; yy++) {
        const onRing =
          xx === cx - radius || xx === cx + radius || yy === cy - radius || yy === cy + radius;
        if (radius > 0 && !onRing) continue;
        if (occupiedCells.has(`${xx},${yy}`)) continue;
        const c = pow(xx - tx, 2) + pow(yy - ty, 2);
        if (c < cost) {
          best = [xx, yy];
          cost = c;
        }
      }
    }
    if (cost < Infinity) break;
  }
  return best;
}

/**
 * Go's `initializeByGraphDistance`: for 4 to 64 nodes, at most 256 edges, no fixed node and a
 * connected graph, places the nodes on integer cells by a stress layout of their graph
 * distances. Reports whether it placed them. It draws no random numbers.
 */
export function initializeByGraphDistance(ctx: RunContext, graph: Graph): boolean {
  // Go validates the graph first (`layoutgraph.Validate`, the topology preflight): #1479.
  const n = graph.nodes.length;
  if (n < 4 || n > 64 || graph.edges.length > 256 || graphHasFixedNode(graph)) return false;
  // Near-only or indirect connectivity falls back to ordinary initialization.
  const d = graphDistances(graph);
  if (d === undefined) return false;
  const { x, y } = relax(d, n);
  const order = Array.from({ length: n }, (_, i) => i);
  // Go's sort.SliceStable: any stable sort gives its order.
  order.sort((a, b) => (graph.nodes[b]?.edges.length ?? 0) - (graph.nodes[a]?.edges.length ?? 0));
  const occupiedCells = new Set<string>();
  const points: Point[] = new Array<Point>(n);
  for (const i of order) {
    const tx = (x[i] as number) * 2 + n;
    const ty = (y[i] as number) * 2 + n;
    const best = nearestFreeCell(occupiedCells, tx, ty, n);
    occupiedCells.add(`${best[0]},${best[1]}`);
    points[i] = newPoint(best[0], best[1]);
  }
  graph.nodes.forEach((node, i) => (node.topLeft = points[i]));
  return true;
}
