/**
 * The block layout's invariants (R-LAYOUT-3, spec #521 §Testing): what every layout must
 * satisfy. Empty when they hold; otherwise one line per violation. The conformance sweep runs
 * them over the parser-produced corpus, the layout specs over the edge cases.
 *
 * - no number is NaN or infinite;
 * - siblings never overlap (their boxes: the outline's, a space's cell);
 * - siblings in the same grid row of the same parent have equal cell heights (#1194);
 * - a child that does not overflow is inside its composite. Overflow is read off the boxes, not
 *   the grid's rules: the composite's children form rows (one centre line each); a row
 *   overflows when its cells and the gaps around them (`padding` before, between and after)
 *   are wider than the composite, or when it ends below it (the label band, D444, then the
 *   rows above and their gaps). That covers v12's three ways out: a block wider than the rest
 *   of its row, a grid v12 sized one column per child though its children span more, and v12's
 *   even stretch, which gives every child of a stretched composite the same width, so a
 *   spanning composite comes out narrower than the grid its children were sized in;
 * - each edge starts on its start block's outline and ends on its end block's;
 * - everything drawn is inside `bounds`.
 */
import { isComposite } from '../model.ts';
import { outlineDistance } from '../shapes/outline.ts';
import { blockIndex, drawnBoxes } from './layout.ts';
import type { BlockLayout, BlockNodeLayout, Rect } from './types.ts';
import {
  EPS,
  numbers,
  rectInside as inside,
  rectsOverlap as overlaps,
  rectText,
} from '@mermaid-js/shared/testing/layout-invariants';

const printed = (r: Rect): string => rectText(r, 2);

/** The violations of `layout`. */
export function blockLayoutViolations(layout: BlockLayout): string[] {
  const out: string[] = [];
  for (const [path, n] of numbers(layout, 'layout')) {
    if (!Number.isFinite(n)) out.push(`${path} is ${n}`);
  }
  if (out.length > 0) return out;
  const b = layout.bounds;
  const eps = EPS * Math.max(1, Math.abs(b.x), Math.abs(b.y), b.width, b.height);

  // Children by parent (-1: the top level), in order.
  const groups = new Map<number, number[]>();
  layout.blocks.forEach((block, i) => {
    const key = block.parent ?? -1;
    let siblings = groups.get(key);
    if (!siblings) groups.set(key, (siblings = []));
    siblings.push(i);
  });
  for (const [parent, kids] of groups) {
    siblingsApart(layout.blocks, kids, eps, out);
    equalRowHeights(layout.blocks, kids, eps, out);
    if (parent >= 0) {
      const p = layout.blocks[parent]!;
      if (isComposite(p)) childrenInside(layout, p, kids, eps, out);
    }
  }
  edgesOnOutlines(layout, eps, out);
  for (const [what, box] of drawnBoxes(layout)) {
    if (!inside(box, layout.bounds, eps)) {
      out.push(`${what} ${printed(box)} is outside the bounds ${printed(layout.bounds)}`);
    }
  }
  return out;
}

/**
 * No two siblings' boxes overlap. The boxes go into buckets of a grid as large as their mean
 * size, and only boxes sharing a bucket are compared, so a long row or column costs one pass.
 */
function siblingsApart(
  blocks: readonly BlockNodeLayout[],
  kids: readonly number[],
  eps: number,
  out: string[]
): void {
  let size = 0;
  for (const i of kids) size += blocks[i]!.box.width + blocks[i]!.box.height;
  size = Math.max(size / (2 * kids.length), eps, 1);
  const buckets = new Map<string, number[]>();
  const seen = new Set<string>();
  // Compares `i` with what its bucket holds, then adds it.
  const meet = (key: string, i: number): void => {
    let bucket = buckets.get(key);
    if (!bucket) buckets.set(key, (bucket = []));
    for (const j of bucket) {
      const pair = `${j},${i}`;
      if (seen.has(pair) || !overlaps(blocks[i]!.box, blocks[j]!.box, eps)) continue;
      seen.add(pair);
      out.push(`siblings ${blocks[j]!.id} and ${blocks[i]!.id} overlap`);
    }
    bucket.push(i);
  };
  for (const i of kids) {
    const a = blocks[i]!.box;
    const [cx0, cx1] = [Math.floor(a.x / size), Math.floor((a.x + a.width) / size)];
    const [cy0, cy1] = [Math.floor(a.y / size), Math.floor((a.y + a.height) / size)];
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) meet(`${cx},${cy}`, i);
    }
  }
}

/** The children of a parent in rows: one per centre line, top to bottom. */
function rows(blocks: readonly BlockNodeLayout[], kids: readonly number[], eps: number) {
  const out: number[][] = [];
  const centre = (i: number): number => blocks[i]!.cell.y + blocks[i]!.cell.height / 2;
  for (const i of [...kids].sort((a, b) => centre(a) - centre(b))) {
    const row = out.at(-1);
    if (row && Math.abs(centre(row[0]!) - centre(i)) <= eps) row.push(i);
    else out.push([i]);
  }
  return out;
}

/** Sibling blocks sharing a grid row (same centre line) have equal cell heights (#1194). */
function equalRowHeights(
  blocks: readonly BlockNodeLayout[],
  kids: readonly number[],
  eps: number,
  out: string[]
): void {
  for (const row of rows(blocks, kids, eps)) {
    const first = blocks[row[0]!]!;
    for (let k = 1; k < row.length; k++) {
      const sibling = blocks[row[k]!]!;
      if (Math.abs(sibling.cell.height - first.cell.height) > eps) {
        out.push(
          `row siblings ${first.id} (height ${first.cell.height.toFixed(2)}) and ${sibling.id} (height ${sibling.cell.height.toFixed(2)}) differ`
        );
      }
    }
  }
}

/** Each child in a row that fits its composite is inside it. */
function childrenInside(
  layout: BlockLayout,
  parent: BlockNodeLayout,
  kids: readonly number[],
  eps: number,
  out: string[]
): void {
  const { blocks, padding } = layout;
  const band = parent.label ? padding + parent.label.height : 0;
  let bottom = parent.cell.y + band + padding;
  for (const row of rows(blocks, kids, eps)) {
    let width = padding;
    let height = 0;
    for (const i of row) {
      width += blocks[i]!.cell.width + padding;
      height = Math.max(height, blocks[i]!.cell.height);
    }
    bottom += height;
    const fits =
      width <= parent.cell.width + eps && bottom <= parent.cell.y + parent.cell.height + eps;
    bottom += padding;
    if (!fits) continue;
    for (const i of row) {
      const child = blocks[i]!;
      if (!inside(child.box, parent.box, eps)) {
        out.push(
          `${child.id} ${printed(child.box)} is outside its composite ${parent.id} ${printed(parent.box)}`
        );
      }
    }
  }
}

/** Each edge's first point on its start's outline, its last on its end's. */
function edgesOnOutlines(layout: BlockLayout, eps: number, out: string[]): void {
  const byId = blockIndex(layout.blocks);
  for (const e of layout.edges) {
    const ends: [string, BlockNodeLayout | undefined, number][] = [
      ['starts', byId.get(e.start), 0],
      ['ends', byId.get(e.end), e.points.length - 1],
    ];
    for (const [what, block, at] of ends) {
      const p = e.points[at];
      if (!block?.outline || !p) {
        out.push(`edge ${e.id} ${what} on no block`);
        continue;
      }
      const d = outlineDistance(block.outline, {
        x: p.x - block.centre.x,
        y: p.y - block.centre.y,
      });
      // The outline's own scale, so a large block's float error is not a violation.
      const tol = eps * Math.max(1, block.box.width, block.box.height) * 10;
      if (d > tol) out.push(`edge ${e.id} ${what} ${d.toFixed(6)} off ${block.id}'s outline`);
    }
  }
}
