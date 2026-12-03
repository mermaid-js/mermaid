/**
 * Routes around other edges' labels (D877, mermaid-js/mermaid-v13#1651). Labels are placed on
 * routes that are already there, so a label can land on another edge's route. Each pass paints
 * every label onto the lattice, routes the edges that run through a label of another edge again,
 * for which running through a label is dear (`COST.label`), and places the labels again. The
 * passes are bounded (`PASSES`); what still runs through a label after them stays: crossing a
 * label is the last resort, and never fails a layout. An edge may always run through its own
 * label, which sits on it.
 *
 * The behaviour is that of v12's grid labels by timmy-wright (develop a9d92c6abe,
 * `layout-algorithms/grid/edgeLabels.ts`, `positionGridEdgeLabels`), which reroutes around the
 * whole set of labels, retries, and lets an edge through a label as its last fallback.
 */
import type { LayoutGraph, LayoutModel } from '../types.ts';
import { paint } from './lattice.ts';
import { reinstate, routePlan, withdraw, type Plan, type Routing } from './router.ts';
import { rectAt } from './scene.ts';

/** How often routes are moved off labels and the labels placed again. */
const PASSES = 2;
/** Room kept around a label. */
const ROOM = 4;

/** Paints every placed label of `model` onto the lattice, as 1 + its edge's index. */
function paintLabels(r: Routing, graph: LayoutGraph, model: LayoutModel): void {
  const l = r.l!;
  l.labelH.fill(0);
  l.labelV.fill(0);
  graph.edges.forEach((e, index) => {
    const placed = model.edges.get(e.id)!;
    for (const [at, size] of [
      [placed.label, e.label],
      [placed.startLabel, e.startLabel],
      [placed.endLabel, e.endLabel],
    ] as const) {
      if (!at || !size) continue;
      const b = rectAt(at, size);
      const room = { x0: b.x0 - ROOM, y0: b.y0 - ROOM, x1: b.x1 + ROOM, y1: b.y1 + ROOM };
      paint(l, l.labelH, l.labelV, room, index + 1);
    }
  });
}

/** Whether the route of `p` runs through a label of another edge. */
function crossesLabel(r: Routing, p: Plan): boolean {
  const l = r.l!;
  const path = p.path;
  if (!path) return false;
  for (let k = 0; k + 1 < path.length; k++) {
    const [a, b] = [path[k]!, path[k + 1]!];
    const label = (Math.abs(a - b) === 1 ? l.labelH : l.labelV)[Math.min(a, b)]!;
    if (label !== 0 && label !== p.index + 1) return true;
  }
  return false;
}

/**
 * Moves the routes of `r` off the labels of other edges, as far as `PASSES` passes do it.
 * `place` places every label of `model` again, on the routes as they then are.
 */
export function avoidLabels(
  r: Routing,
  graph: LayoutGraph,
  model: LayoutModel,
  place: () => void
): void {
  if (!r.l) return;
  for (let pass = 0; pass < PASSES; pass++) {
    paintLabels(r, graph, model);
    const moved = r.order.filter((p) => crossesLabel(r, p));
    if (moved.length === 0) return;
    for (const p of moved) {
      const old = withdraw(r, p);
      if (!routePlan(r, p)) reinstate(r, p, old);
    }
    place();
  }
}
