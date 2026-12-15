import {
  DOWN,
  DX,
  DY,
  INTO,
  LEFT,
  opposite,
  repairRoutes,
  RIGHT,
  UP,
} from '@mermaid-js/core/ascii';
import type { Dir } from '@mermaid-js/core/ascii';
import type { LayoutGraph, Point, RoutePoint, Side } from '@mermaid-js/core/layout';
import type { ArchitectureLayout } from '../layout/layout.ts';
import type { ArchitectureSide } from '../model.ts';
import { joinsPorts } from '@mermaid-js/shared/ascii';
import type { Endpoint, Scene } from './geometry.ts';

const sideOf: Record<ArchitectureSide, Side> = { L: 'left', R: 'right', T: 'top', B: 'bottom' };
const outward: Record<ArchitectureSide, Dir> = { L: LEFT, R: RIGHT, T: UP, B: DOWN };

function position(scene: Scene, end: Endpoint): Point {
  const box = scene.boxes.get(end.id)!;
  const dir = outward[end.side];
  const across = DY[dir] === 0;
  const count = scene.counts.get(end.id + ':' + end.side) ?? 1;
  const span = across ? box.height : box.width;
  const middle = Math.floor(span / 2) + (end.border && across ? 2 : 0);
  const desired = middle + 2 * end.slot - count + 1;
  const offset = span === 1 ? 0 : Math.min(span - 2, Math.max(1, desired));
  const x = across ? box.x + (dir === RIGHT ? box.width - 1 : 0) : box.x + offset;
  const y = across ? box.y + offset : box.y + (dir === DOWN ? box.height - 1 : 0);
  return { x: x + DX[dir], y: y + DY[dir] };
}

function seed(a: Endpoint, b: Endpoint, s: Point, t: Point): RoutePoint[] {
  const u = outward[a.side],
    v = outward[b.side];
  const p = { x: s.x + DX[u], y: s.y + DY[u] },
    q = { x: t.x + DX[v], y: t.y + DY[v] };
  const bends: Point[] = [];
  if (DX[u] && DX[v]) {
    const x = Math.floor((p.x + q.x) / 2);
    bends.push({ x, y: p.y }, { x, y: q.y });
  } else if (DY[u] && DY[v]) {
    const y = Math.floor((p.y + q.y) / 2);
    bends.push({ x: p.x, y }, { x: q.x, y });
  } else bends.push(DX[u] ? { x: q.x, y: p.y } : { x: p.x, y: q.y });
  return [s, p, ...bends, q, t].map((point) => ({ ...point, axis: 'h' }));
}

/** Seed the snapped paths at their named ports before exposing the layout to extensions. */
export function seedRoutes(scene: Scene, layout: ArchitectureLayout): void {
  layout.architecture.graph.edges.forEach((e, i) => {
    const { source, target } = scene.ends[i]!;
    scene.placement.edges.set(e.id, {
      points: seed(source, target, position(scene, source), position(scene, target)),
      ports: { source: sideOf[source.side], target: sideOf[target.side] },
    });
  });
}

export function routesOf(
  scene: Scene,
  layout: ArchitectureLayout
): ReturnType<typeof repairRoutes> {
  const placement = { ...scene.placement, edges: new Map(scene.placement.edges) };
  const edges = layout.architecture.graph.edges.map((e, i) => {
    const { source, target } = scene.ends[i]!;
    const route = placement.edges.get(e.id);
    if (route && scene.boxes.has(source.id) && scene.boxes.has(target.id)) {
      const start = position(scene, source);
      const end = position(scene, target);
      if (!joinsPorts(route.points, start, end))
        placement.edges.set(e.id, { ...route, points: seed(source, target, start, end) });
    }
    return { ...e, source: source.id, target: target.id };
  });
  const graph: LayoutGraph = {
    ...layout.architecture.graph,
    groups: layout.architecture.graph.groups.map(({ title: _, ...group }) => group),
    edges,
    grid: 1,
  };
  return repairRoutes(graph, placement);
}

export const into = (e: Endpoint): Dir => INTO[sideOf[e.side]];
export function borderCell(point: Point, end: Endpoint): Point {
  const d = opposite(outward[end.side]);
  return { x: point.x + DX[d], y: point.y + DY[d] };
}
