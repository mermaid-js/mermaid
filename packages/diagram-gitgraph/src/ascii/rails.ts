import { own, type GitOwners } from './colours.ts';
import type { Canvas } from '@mermaid-js/core/ascii';
import {
  armOf,
  checkCellWork,
  glyphFor,
  opposite,
  type Dir,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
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

  private work = 0;
  private width = 0;
  private height = 0;
  private readonly paths: { points: readonly Point[]; path: number; lane: number }[] = [];
  constructor(private readonly maxWork: number) {}

  path(points: readonly Point[], path: number, lane: number): void {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!;
      this.width = Math.max(this.width, a.x + 1, b.x + 1);
      this.height = Math.max(this.height, a.y + 1, b.y + 1);
      this.work += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    }
    checkCellWork(Math.max(this.work, this.width * this.height), this.maxWork);
    this.paths.push({ points, path, lane });
  }

  private trace(points: readonly Point[], path: number, lane: number): void {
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
    for (const { points, path, lane } of this.paths) this.trace(points, path, lane);
    for (const [y, row] of this.rows)
      for (const [x, cell] of row) {
        own(canvas, owner, 'connector', cell.lane);
        const cross = cell.arms === 0x55 && cell.paths.size > 1;
        const crossing = glyphs.name === 'unicode' ? '╪' : '#';
        canvas.set(x, y, cross ? crossing : (glyphFor(cell.arms, glyphs) ?? glyphs.solid.h));
      }
  }
}
