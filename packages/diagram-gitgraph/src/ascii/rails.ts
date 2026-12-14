import { own, type GitOwners } from './colours.ts';
import type { Canvas } from '@mermaid-js/core/ascii';
import { armOf, glyphFor, opposite, type Dir, type GlyphSet } from '@mermaid-js/core/ascii';
import { dirOf } from '@mermaid-js/shared/ascii';
import type { Point } from '@mermaid-js/core/layout';

interface Ink {
  arms: number;
  paths: Set<number>;
  lane: number;
}

/** A route owns both arms through a crossing. Distinct through paths cross without joining. */
export class Rails {
  private readonly rows = new Map<number, Map<number, Ink>>();

  path(points: readonly Point[], path: number, lane: number): void {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      const dx = Math.sign(b.x - a.x),
        dy = Math.sign(b.y - a.y);
      const d = dirOf(a, b);
      for (let x = a.x, y = a.y; x !== b.x || y !== b.y; x += dx, y += dy) {
        this.arm(x, y, d, path, lane);
        this.arm(x + dx, y + dy, opposite(d), path, lane);
      }
    }
  }

  private arm(x: number, y: number, direction: Dir, path: number, lane: number): void {
    let row = this.rows.get(y);
    if (!row) this.rows.set(y, (row = new Map<number, Ink>()));
    let cell = row.get(x);
    if (!cell) row.set(x, (cell = { arms: 0, paths: new Set(), lane }));
    cell.arms |= armOf(direction, 1);
    cell.paths.add(path);
  }

  draw(canvas: Canvas, glyphs: GlyphSet, owner?: GitOwners): void {
    for (const [y, row] of this.rows)
      for (const [x, cell] of row) {
        own(canvas, owner, 'connector', cell.lane);
        const cross = cell.arms === 0x55 && cell.paths.size > 1;
        const crossing = glyphs.name === 'unicode' ? '╪' : '#';
        canvas.set(x, y, cross ? crossing : (glyphFor(cell.arms, glyphs) ?? glyphs.solid.h));
      }
  }
}
