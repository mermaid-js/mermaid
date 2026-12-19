/**
 * What the `grid` router routes around (D877, mermaid-js/mermaid-v13#1651): the placed boxes of
 * every node and group and every group's title, as one list with the group each sits in. A
 * title's box is its text with `TITLE_ROOM` about it, not the whole band it stands in (D877). Written
 * for v13's layout contract after the obstacle model of v12's grid router by timmy-wright
 * (develop a9d92c6abe, `layout-algorithms/grid/routerTopology.ts`).
 */
import type { LayoutGraph, LayoutModel, Point, Size } from '@mermaid-js/core/layout';
import type { Rect } from './edges.ts';

export interface SceneBox extends Rect {
  id: string;
  kind: 'node' | 'group' | 'title';
  /** The index of the group around it; -1 at the top level. A title's is its own group. */
  parent: number;
}

export interface Scene {
  /** Groups from the outermost in, then titles, then nodes: the order they are painted in. */
  boxes: SceneBox[];
  /** A node's or a group's index in `boxes`, by id. */
  at: Map<string, number>;
  /** The nodes and groups directly in each group, and at the top level (-1). */
  children: Map<number, number[]>;
  /** The index of each titled group's title, by the group's index. */
  titles: Map<number, number>;
}

/** The room a route keeps from a group's title (v12's label clearance). */
const TITLE_ROOM = 6;

/** A group's title with `TITLE_ROOM` about it, as far as it is inside the group `g`. */
function titleWall(t: Rect, g: Rect): Rect {
  return {
    x0: Math.max(g.x0, t.x0 - TITLE_ROOM),
    y0: Math.max(g.y0, t.y0 - TITLE_ROOM),
    x1: Math.min(g.x1, t.x1 + TITLE_ROOM),
    y1: Math.min(g.y1, t.y1 + TITLE_ROOM),
  };
}

export const rectAt = (p: Point, s: Size): Rect => ({
  x0: p.x - s.width / 2,
  y0: p.y - s.height / 2,
  x1: p.x + s.width / 2,
  y1: p.y + s.height / 2,
});

/** The scene of a placed graph; `depth` is each group's nesting depth, the outermost at 0. */
export function buildScene(
  graph: LayoutGraph,
  placed: Pick<LayoutModel, 'nodes' | 'groups'>,
  depth: ReadonlyMap<string, number>
): Scene {
  const groups = [...graph.groups].sort((a, b) => depth.get(a.id)! - depth.get(b.id)!);
  const boxes: SceneBox[] = [];
  const at = new Map<string, number>();
  const children = new Map<number, number[]>([[-1, []]]);
  const titles = new Map<number, number>();
  const add = (id: string, kind: SceneBox['kind'], r: Rect, parent: string | undefined): void => {
    // A parent that is no group is the top level, as in placement.
    const up = parent !== undefined && depth.has(parent) ? at.get(parent)! : -1;
    if (kind === 'title') titles.set(up, boxes.length);
    else {
      at.set(id, boxes.length);
      children.get(up)!.push(boxes.length);
      if (kind === 'group') children.set(boxes.length, []);
    }
    boxes.push({ ...r, id, kind, parent: up });
  };
  for (const g of groups) {
    const b = placed.groups.get(g.id)!;
    add(g.id, 'group', rectAt(b, b), g.parent);
  }
  for (const g of groups) {
    if (!g.title) continue;
    const text = rectAt(placed.groups.get(g.id)!.title, g.title);
    add(g.id, 'title', titleWall(text, boxes[at.get(g.id)!]!), g.id);
  }
  for (const n of graph.nodes) {
    const b = placed.nodes.get(n.id)!;
    add(n.id, 'node', rectAt(b, b), n.parent);
  }
  return { boxes, at, children, titles };
}

/** The groups around box `i`, innermost first. */
export function around(scene: Scene, i: number): number[] {
  const out: number[] = [];
  for (let p = scene.boxes[i]!.parent; p >= 0; p = scene.boxes[p]!.parent) out.push(p);
  return out;
}
