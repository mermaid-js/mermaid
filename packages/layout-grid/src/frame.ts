/**
 * One container's grid (D879), as v12's `layoutContainer` sizes it (develop a9d92c6abe,
 * `layout-algorithms/grid/layoutCore.ts` and `labelSpacing.ts`), re-implemented: tracks are the
 * occupied rows and columns only, in coordinate order; a column is as wide as its widest stack,
 * a row as tall as its tallest; the gap after a track is `rowGap` or `columnGap`, or more where
 * a labelled edge between neighbouring tracks needs the room. A stack sits in its cell by its
 * vertical alignment and each item in it by its horizontal one.
 */
import type { Point, Size } from '@mermaid-js/core/layout';
import type { Cell } from './cells.ts';
import type { GridSettings } from './settings.ts';

/** Room a label needs along its edge beyond its own length: v12's 12 at each end, and 2. */
const LABEL_ROOM = 12 + 12 + 2;

/** A labelled edge between two direct children of the container. */
export interface LabelledEdge {
  source: string;
  target: string;
  label: Size;
}

/** Where a container's content starts inside it, and its least size around that content. */
export interface Insets {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** The least width, for a title wider than the content. */
  minWidth: number;
}

export interface Frame extends Size {
  /** Each child's centre, from the container's top left. */
  centres: Map<string, Point>;
}

/** Tracks in order, each with its size: the largest stack across (or along) it. */
function tracks(
  cells: readonly Cell[],
  axis: 'row' | 'column',
  sizes: number[]
): Map<number, number> {
  const out = new Map<number, number>();
  cells.forEach((c, i) => out.set(c[axis], Math.max(out.get(c[axis]) ?? 0, sizes[i]!)));
  return new Map([...out].sort((a, b) => a[0] - b[0]));
}

/** Whether a label `cross` wide, centred on `track`, stays off every other track. */
function fitsAcross(
  track: number,
  cross: number,
  sizes: Map<number, number>,
  gap: number
): boolean {
  let at = 0;
  const starts = new Map<number, number>();
  for (const [t, size] of sizes) {
    starts.set(t, at);
    at += size + gap;
  }
  const mid = starts.get(track)! + sizes.get(track)! / 2;
  return [...sizes].every(
    ([t, size]) =>
      t === track || mid + cross / 2 <= starts.get(t)! || mid - cross / 2 >= starts.get(t)! + size
  );
}

/**
 * The gap after each track that a labelled edge between it and the next track widens: to the
 * label's length along the edge and `LABEL_ROOM`, when the label fits across its own track.
 */
function labelGaps(
  cells: readonly Cell[],
  edges: readonly LabelledEdge[],
  rows: Map<number, number>,
  columns: Map<number, number>,
  s: GridSettings
): { row: Map<number, number>; column: Map<number, number> } {
  const at = new Map<string, Cell>();
  for (const c of cells) for (const p of c.items) at.set(p.item.id, c);
  const row = new Map<number, number>();
  const column = new Map<number, number>();
  const neighbours = (order: number[], a: number, b: number): boolean =>
    order.indexOf(Math.max(a, b)) === order.indexOf(Math.min(a, b)) + 1;
  const rowOrder = [...rows.keys()];
  const columnOrder = [...columns.keys()];
  const widen = (gaps: Map<number, number>, track: number, need: number) =>
    gaps.set(track, Math.max(gaps.get(track) ?? 0, need));
  for (const e of edges) {
    const a = at.get(e.source);
    const b = at.get(e.target);
    if (!a || !b) continue;
    const across = a.row === b.row && neighbours(columnOrder, a.column, b.column);
    const down = !across && a.column === b.column && neighbours(rowOrder, a.row, b.row);
    if (across && fitsAcross(a.row, e.label.height, rows, s.rowGap))
      widen(column, Math.min(a.column, b.column), e.label.width + LABEL_ROOM);
    if (down && fitsAcross(a.column, e.label.width, columns, s.columnGap))
      widen(row, Math.min(a.row, b.row), e.label.height + LABEL_ROOM);
  }
  return { row, column };
}

/** Each track's start, from 0, with the gap after each but the last. */
function origins(
  sizes: Map<number, number>,
  gap: (track: number) => number
): [Map<number, number>, number] {
  const out = new Map<number, number>();
  let at = 0;
  let last = 0;
  for (const [track, size] of sizes) {
    if (out.size > 0) at += gap(last);
    out.set(track, at);
    at += size;
    last = track;
  }
  return [out, at];
}

const FACTOR = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 } as const;

/** Lays the cells of one container out inside `insets`. */
export function layoutFrame(
  cells: readonly Cell[],
  edges: readonly LabelledEdge[],
  insets: Insets,
  s: GridSettings
): Frame {
  // `reduce`, not a spread, so a stack of any size does not overflow the call stack.
  const stackWidths = cells.map((c) => c.items.reduce((w, p) => Math.max(w, p.item.width), 0));
  const stackHeights = cells.map(
    (c) => c.items.reduce((sum, p) => sum + p.item.height, 0) + s.cellGap * (c.items.length - 1)
  );
  const columns = tracks(cells, 'column', stackWidths);
  const rows = tracks(cells, 'row', stackHeights);
  const gaps = labelGaps(cells, edges, rows, columns, s);
  const [columnAt, contentWidth] = origins(columns, (t) =>
    Math.max(s.columnGap, gaps.column.get(t) ?? 0)
  );
  const [rowAt, contentHeight] = origins(rows, (t) => Math.max(s.rowGap, gaps.row.get(t) ?? 0));
  const width = Math.max(contentWidth + insets.left + insets.right, insets.minWidth);
  // A title wider than the content centres the content between the insets.
  const left = insets.left + (width - insets.left - insets.right - contentWidth) / 2;
  const centres = new Map<string, Point>();
  cells.forEach((cell, i) => {
    const x0 = left + columnAt.get(cell.column)!;
    const w = columns.get(cell.column)!;
    let y =
      insets.top +
      rowAt.get(cell.row)! +
      (rows.get(cell.row)! - stackHeights[i]!) * FACTOR[cell.verticalAlign];
    for (const { item, horizontalAlign } of cell.items) {
      centres.set(item.id, {
        x: x0 + (w - item.width) * FACTOR[horizontalAlign] + item.width / 2,
        y: y + item.height / 2,
      });
      y += item.height + s.cellGap;
    }
  });
  return { width, height: contentHeight + insets.top + insets.bottom, centres };
}
