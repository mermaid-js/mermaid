// cspell:words Grooff
// The text-grid canvas (DESIGN §6.3, D76). Ported from mermaid-ascii's `drawing`
// (pkg/graph/draw.go at 5a9df15: `mkDrawing`, `increaseSize`, `drawTextCells`,
// `drawingToString`; https://github.com/AlexanderGrooff/mermaid-ascii, MIT, (c) 2023
// Alexander Grooff). Changed: row-major, grows on write, keeps wide graphemes whole when
// overwritten, merges line glyphs through `junction`, and trims trailing spaces.
import { LimitError } from '../limits/index.ts';
import type { TextRenderContext } from '../pipeline/types.ts';
import { CanvasOwnership, type CellOwner } from './ownership.ts';
import { junction } from './glyphs.ts';

/** The content of a cell covered by the right half of a wide grapheme. */
const CONTINUATION = '';
const UNOWNED: CellOwner = Object.freeze({});

const cellIndex = (n: number): boolean => Number.isSafeInteger(n) && n >= 0;

/** One unit of layout work is one cell, one empty row, or one step along a text route. */
export function checkCellWork(work: number, max: number): void {
  if (work > max || work < 0 || !Number.isSafeInteger(work))
    throw new LimitError(
      'maxLayoutWork',
      max,
      work,
      work > max
        ? `Text rendering needs ${work} cells or route steps, over the work limit of ${max}.`
        : `Text rendering work must be a non-negative safe integer. Received ${work}.`
    );
}

/** Shared by the independently sized canvases of one text drawing. */
export class CellBudget {
  private used = 0;

  constructor(private readonly max: number) {}

  reserve(cells: number): void {
    checkCellWork(cells, this.max);
    const next = this.used + cells;
    checkCellWork(next, this.max);
    this.used = next;
  }
}

/** Rows × columns of cells, addressed (x = column, y = row) from the top left. */
export class Canvas {
  private readonly grid: string[][] = [];
  private width = 0;

  readonly ownership?: CanvasOwnership;

  constructor(
    columns = 0,
    rows = 0,
    styleCells?: TextRenderContext['styleCells'],
    private readonly maxWork: number | CellBudget = Infinity
  ) {
    if (styleCells) this.ownership = new CanvasOwnership(styleCells);
    this.grow(columns, rows);
  }

  get columns(): number {
    return this.width;
  }

  get rows(): number {
    return this.grid.length;
  }

  /** The grapheme at a cell: a space when empty or outside, `''` in a continuation cell. */
  get(x: number, y: number): string {
    return cellIndex(x) && cellIndex(y) ? (this.grid.at(y)?.at(x) ?? ' ') : ' ';
  }

  /**
   * Writes one grapheme `width` cells wide, growing the canvas to fit. A wide grapheme
   * partly overwritten is blanked rather than left torn. Cells left of or above the
   * origin are dropped.
   */
  set(x: number, y: number, grapheme: string, width = 1, owner?: CellOwner): void {
    if (!cellIndex(x) || !cellIndex(y)) return;
    this.grow(x + Math.max(width, 1), y + 1);
    const row = this.grid.at(y)!;
    let head = x;
    while (head > 0 && row[head] === CONTINUATION) head--;
    row.fill(' ', head, x);
    if (head < x) this.ownership?.mark(head, y, x - head, {});
    this.ownership?.mark(x, y, Math.max(width, 1), owner);
    row[x] = grapheme;
    if (width > 1) row.fill(CONTINUATION, x + 1, x + width);
    const end = x + Math.max(width, 1);
    let tail = end;
    while (row[tail] === CONTINUATION) row[tail++] = ' ';
    if (tail > end) this.ownership?.mark(end, y, tail - end, {});
  }

  /** Erases the grapheme and any style it owned at this cell. */
  clear(x: number, y: number): void {
    this.set(x, y, ' ', 1, UNOWNED);
  }

  /** Draws a line glyph, merging it with the one already there (`junction`). */
  draw(x: number, y: number, glyph: string): void {
    this.set(x, y, junction(this.get(x, y), glyph));
  }

  /** Rows joined with `\n`, trailing spaces trimmed from each. */
  toString(): string {
    // A loop from the end: `/ +$/` backtracks quadratically on wide rows with many space runs.
    // Empty cells (the right half of a wide character) join to nothing, so they trim too.
    return this.grid
      .map((row) => {
        let end = row.length;
        while (end > 0 && (row[end - 1] === ' ' || row[end - 1] === '')) end--;
        return row.slice(0, end).join('');
      })
      .join('\n');
  }

  private grow(columns: number, rows: number): void {
    if (columns <= this.width && rows <= this.grid.length) return;
    // Even an empty row allocates an array.
    const cells = Math.max(1, columns, this.width) * Math.max(rows, this.grid.length);
    if (typeof this.maxWork === 'number') checkCellWork(cells, this.maxWork);
    else this.maxWork.reserve(cells - Math.max(1, this.width) * this.grid.length);
    if (columns > this.width) {
      for (const row of this.grid) while (row.length < columns) row.push(' ');
      this.width = columns;
    }
    while (this.grid.length < rows) this.grid.push(Array<string>(this.width).fill(' '));
  }
}
