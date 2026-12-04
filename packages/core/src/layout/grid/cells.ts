/**
 * Which cell each direct child of one container takes (D879), as v12's `resolveGridPlacements`
 * (develop a9d92c6abe, `layout-algorithms/grid/placement.ts`) assigns them, re-implemented:
 * explicit cells are reserved first; then, in graph order, an item with only a `row` takes the
 * first free column of that row, one with only a `column` the first free row of that column, and
 * the rest fill cells row by row, `grid.columns` wide (or `ceil(sqrt(n))` when it is 0). Each
 * cursor starts at 1 and only moves forward. Siblings that name one cell stack in it.
 */
import { MermaidError } from '../../pipeline/errors.ts';
import type { GridPlacement } from './placements.ts';
import type { GridSettings, HorizontalAlign, VerticalAlign } from './settings.ts';

/** A direct child of a container: a node, or a group already laid out. */
export interface Item {
  id: string;
  width: number;
  height: number;
  placement?: GridPlacement;
}

export interface Placed {
  item: Item;
  horizontalAlign: HorizontalAlign;
}

/** One occupied cell: its tracks and the items stacked in it, top to bottom. */
export interface Cell {
  row: number;
  column: number;
  items: Placed[];
  verticalAlign: VerticalAlign;
}

/** `GRID_CELL_ALIGNMENT_CONFLICT`: siblings in one cell that ask for different vertical alignments. */
function conflict(cell: Cell, item: Item, align: VerticalAlign, container: string): MermaidError {
  const names = [...cell.items.map((p) => p.item.id), item.id].map((id) => `"${id}"`).join(', ');
  const message = `Conflicting vertical alignment in cell (${cell.row}, ${cell.column}) of ${container}: ${names} ask for "${cell.verticalAlign}" and "${align}".`;
  return new MermaidError('SEMANTIC', message, {
    diagnostics: [
      {
        severity: 'error',
        code: 'GRID_CELL_ALIGNMENT_CONFLICT',
        message,
        range: { start: 0, end: 0 },
      },
    ],
  });
}

const key = (row: number, column: number): string => `${row}:${column}`;

/** The first `n >= from` for which `taken(n)` is false. */
function firstFree(from: number, taken: (n: number) => boolean): number {
  let n = from;
  while (taken(n)) n++;
  return n;
}

/**
 * The cells `items` take in a container named `container` (for the error), sorted by row and
 * then column. Throws `GRID_CELL_ALIGNMENT_CONFLICT` for a shared cell whose items resolve to
 * different vertical alignments.
 */
export function assignCells(items: readonly Item[], s: GridSettings, container: string): Cell[] {
  const cells = new Map<string, Cell>();
  const take = (row: number, column: number, item: Item): void => {
    const p = item.placement;
    const verticalAlign = p?.verticalAlign ?? s.verticalAlign;
    const placed = { item, horizontalAlign: p?.horizontalAlign ?? s.horizontalAlign };
    const cell = cells.get(key(row, column));
    if (!cell) {
      cells.set(key(row, column), { row, column, items: [placed], verticalAlign });
      return;
    }
    if (cell.verticalAlign !== verticalAlign) throw conflict(cell, item, verticalAlign, container);
    cell.items.push(placed);
  };
  // Explicit cells first, whatever their order: automatic placement goes around them.
  for (const item of items) {
    const p = item.placement;
    if (p?.row !== undefined && p.column !== undefined) take(p.row, p.column, item);
  }
  const width = s.columns > 0 ? s.columns : Math.max(1, Math.ceil(Math.sqrt(items.length)));
  const nextColumn = new Map<number, number>();
  const nextRow = new Map<number, number>();
  let next = 0;
  for (const item of items) {
    const p = item.placement;
    if (p?.row !== undefined && p.column !== undefined) continue;
    if (p?.row !== undefined) {
      const row = p.row;
      const column = firstFree(nextColumn.get(row) ?? 1, (c) => cells.has(key(row, c)));
      nextColumn.set(row, column + 1);
      take(row, column, item);
    } else if (p?.column !== undefined) {
      const column = p.column;
      const row = firstFree(nextRow.get(column) ?? 1, (r) => cells.has(key(r, column)));
      nextRow.set(column, row + 1);
      take(row, column, item);
    } else {
      next = firstFree(next, (i) => cells.has(key(Math.floor(i / width) + 1, (i % width) + 1)));
      take(Math.floor(next / width) + 1, (next % width) + 1, item);
      next++;
    }
  }
  return [...cells.values()].sort((a, b) => a.row - b.row || a.column - b.column);
}
