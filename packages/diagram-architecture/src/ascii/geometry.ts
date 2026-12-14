import type { CellRect } from '@mermaid-js/core/ascii';
import { cellRect } from '@mermaid-js/shared/ascii';
import { placeOnGrid } from '@mermaid-js/core/layout/compass/grid';
import type { LayoutModel, LayoutModelGroup, LayoutModelNode } from '@mermaid-js/core/layout';
import type { ArchitectureLayout } from '../layout/layout.ts';
import type { ArchitectureModel, ArchitectureSide } from '../model.ts';
import { widthOf, type Lines } from './labels.ts';

const sideIndex: Record<ArchitectureSide, number> = { L: 0, R: 1, T: 2, B: 3 };
function gridOf(model: ArchitectureModel, layout: ArchitectureLayout) {
  const { graph } = layout.architecture;
  const nodes = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const groups = new Map(model.groups.map((g, i) => [g.id, i]));
  return placeOnGrid({
    nodes: nodes.size,
    nodeParent: Int32Array.from(graph.nodes, (n) => groups.get(n.parent ?? '') ?? -1),
    groupParent: Int32Array.from(model.groups, (g) => groups.get(g.in ?? '') ?? -1),
    edges: model.edges.map((e) => ({
      a: nodes.get(e.lhsId)!,
      b: nodes.get(e.rhsId)!,
      sa: sideIndex[e.lhsDir],
      sb: sideIndex[e.rhsDir],
    })),
    hints: model.alignments.flatMap((a) =>
      a.members.slice(1).map((id, i) => ({
        a: nodes.get(a.members[i]!)!,
        b: nodes.get(id)!,
        row: a.direction === 'row',
      }))
    ),
  });
}

export interface Endpoint {
  readonly id: string;
  readonly side: ArchitectureSide;
  readonly slot: number;
  readonly border: boolean;
}
export interface Ends {
  source: Endpoint;
  target: Endpoint;
}

function endsOf(model: ArchitectureModel, layout: ArchitectureLayout) {
  const parents = new Map(layout.architecture.graph.nodes.map((n) => [n.id, n.parent]));
  const counts = new Map<string, number>();
  function end(node: string, side: ArchitectureSide, border: boolean): Endpoint {
    const id = border ? parents.get(node)! : node;
    const key = id + ':' + side;
    const slot = counts.get(key) ?? 0;
    counts.set(key, slot + 1);
    return { id, side, slot, border };
  }
  const ends = model.edges.map((e) => ({
    source: end(e.lhsId, e.lhsDir, e.lhsGroup),
    target: end(e.rhsId, e.rhsDir, e.rhsGroup),
  }));
  return { ends, counts };
}

function ranks(values: number[], pitch: number, margin: number) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  return new Map(sorted.map((v, i) => [v, margin + i * pitch]));
}

const centred = (r: CellRect): LayoutModelNode => ({
  x: r.x + (r.width - 1) / 2,
  y: r.y + (r.height - 1) / 2,
  width: r.width,
  height: r.height,
});

export interface Scene {
  readonly placement: LayoutModel;
  readonly boxes: Map<string, CellRect>;
  readonly ends: Ends[];
  readonly counts: Map<string, number>;
}

/** Draw from the actual cell layout, including changes made by postLayout extensions. */
export function sceneOf(model: ArchitectureModel, layout: ArchitectureLayout): Scene {
  const boxes = new Map<string, CellRect>();
  for (const [id, box] of layout.nodes) boxes.set(id, cellRect(box));
  for (const [id, box] of layout.groups) boxes.set(id, cellRect(box));
  return { placement: layout, boxes, ...endsOf(model, layout) };
}

/** Reserve band space around each cell for its enclosing frames and their titles. */
export function geometry(
  model: ArchitectureModel,
  layout: ArchitectureLayout,
  labels: Map<string, Lines>,
  gap: number
): Scene {
  const grid = gridOf(model, layout);
  const { ends, counts } = endsOf(model, layout);
  const boxes = new Map<string, CellRect>();
  const nodes = new Map<string, LayoutModelNode>();
  const groups = new Map<string, LayoutModelGroup>();
  const depths = new Map<string, number>();
  let maxDepth = 0,
    titleHeight = 0,
    width = 1,
    height = 1;
  for (const g of model.groups) {
    const depth = (depths.get(g.in ?? '') ?? 0) + 1;
    depths.set(g.id, depth);
    maxDepth = Math.max(maxDepth, depth);
    titleHeight = Math.max(titleHeight, labels.get(g.id)!.length);
  }
  const ports = (id: string, a: string, b: string) =>
    2 * Math.max(counts.get(id + ':' + a) ?? 0, counts.get(id + ':' + b) ?? 0) + 1;
  for (const n of [...layout.architecture.nodes, ...model.groups]) {
    const text = labels.get(n.id) ?? [];
    width = Math.max(width, widthOf(text) + 2, ports(n.id, 'T', 'B'));
    height = Math.max(height, text.length + 2, ports(n.id, 'L', 'R'));
  }
  const gx = width + 4 * maxDepth + gap;
  const gy = height + 2 * (titleHeight + 2) * maxDepth + gap;
  const cols = [...grid.col],
    rows = [...grid.row];
  model.groups.forEach((_, i) => {
    cols.push(grid.groupCol[i]!, grid.groupCol[i]! + grid.groupCols[i]! - 1);
    rows.push(grid.groupRow[i]!, grid.groupRow[i]! + grid.groupRows[i]! - 1);
  });
  const x = ranks(cols, gx, Math.ceil(gx / 2) + 2),
    y = ranks(rows, gy, Math.ceil(gy / 2) + 2);
  layout.architecture.nodes.forEach((n, i) => {
    const text = labels.get(n.id) ?? [];
    const w = n.kind === 'junction' ? 1 : Math.max(widthOf(text) + 2, ports(n.id, 'T', 'B'));
    const h = n.kind === 'junction' ? 1 : Math.max(text.length + 2, ports(n.id, 'L', 'R'));
    const r = {
      x: x.get(grid.col[i]!)! - Math.floor(w / 2),
      y: y.get(grid.row[i]!)! - Math.floor(h / 2),
      width: w,
      height: h,
    };
    boxes.set(n.id, r);
    nodes.set(n.id, centred(r));
  });
  model.groups.forEach((g, i) => {
    const outer = maxDepth - depths.get(g.id)! + 1;
    const xa = x.get(grid.groupCol[i]!)! - Math.ceil(width / 2) - 2 * outer;
    const xb =
      x.get(grid.groupCol[i]! + grid.groupCols[i]! - 1)! + Math.ceil(width / 2) + 2 * outer;
    const ya = y.get(grid.groupRow[i]!)! - Math.ceil(height / 2) - (titleHeight + 2) * outer;
    const yb = y.get(grid.groupRow[i]! + grid.groupRows[i]! - 1)! + Math.ceil(height / 2) + outer;
    const r = { x: xa, y: ya, width: xb - xa + 1, height: yb - ya + 1 };
    boxes.set(g.id, r);
    groups.set(g.id, {
      ...centred(r),
      title: {
        x: xa + 1 + (widthOf(labels.get(g.id)!) - 1) / 2,
        y: ya + 1 + (labels.get(g.id)!.length - 1) / 2,
      },
    });
  });
  const placement: LayoutModel = {
    width: 0,
    height: 0,
    groups,
    nodes,
    edges: new Map(),
    direction: 'TB',
  };
  for (const r of boxes.values()) {
    placement.width = Math.max(placement.width, r.x + r.width + gap);
    placement.height = Math.max(placement.height, r.y + r.height + gap);
  }
  return { boxes, ends, counts, placement };
}
