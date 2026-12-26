import type { GlyphSet } from '@mermaid-js/core/ascii';
import type { ChartGrid } from '@mermaid-js/shared/ascii/chart';

export interface Frame {
  readonly halfWidth: number;
  readonly top: number;
  readonly mid: number;
  readonly bottom: number;
  readonly digits: number;
}

export function drawFrame(grid: ChartGrid, f: Frame, g: GlyphSet): void {
  const horizontal = g.solid.h.repeat(f.halfWidth);
  const x = f.halfWidth + 1;
  const right = x * 2;
  for (let y = f.top + 1; y < f.bottom; y++) {
    for (const col of [0, x, right]) grid.write(col, y, g.solid.v, 'border');
  }
  grid.write(0, f.top, g.solid.tl + horizontal + g.tee.down + horizontal + g.solid.tr, 'border');
  grid.write(
    0,
    f.mid,
    g.tee.right + horizontal + (g.name === 'ascii' ? '+' : '┼') + horizontal + g.tee.left,
    'border'
  );
  grid.write(0, f.bottom, g.solid.bl + horizontal + g.tee.up + horizontal + g.solid.br, 'border');
}

/** Quantize each half separately: a value beside the boundary must stay in its quadrant. */
function half(value: number, left: number, right: number): number {
  return Math.round(left + (right - left) * value);
}

export function position(f: Frame, x: number, y: number): { x: number; y: number } {
  const middle = f.halfWidth + 1;
  const boxes = Math.floor(f.halfWidth / f.digits);
  const column = (v: number) => half(v, 0, boxes - 1) * f.digits;
  let col = middle;
  if (x < 0.5) col = 1 + column(x * 2);
  if (x > 0.5) {
    // A multi-digit key centered on the axis owns the following cells as well.
    const rightSlots = Math.floor((f.halfWidth + 1 - f.digits) / f.digits);
    col = middle + f.digits + half(x * 2 - 1, 0, rightSlots - 1) * f.digits;
  }
  let row = f.mid;
  if (y > 0.5) row = half(2 - y * 2, f.top + 2, f.mid - 1);
  if (y < 0.5) row = half(1 - y * 2, f.mid + 2, f.bottom - 1);
  return { x: col, y: row };
}
