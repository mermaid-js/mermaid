import { INTO, sideOf, type Canvas, type Dir, type GlyphSet } from '@mermaid-js/core/ascii';
import type { LayoutModel, Point } from '@mermaid-js/core/layout';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { cellRect, cellsOf, drawLineCells, type LabelWriter, tee } from '@mermaid-js/shared/ascii';
import type { ClassEdgeView } from '../layout/index.ts';
import type { RelationType } from '../parser/model.ts';

export interface End {
  readonly into: Dir;
  readonly cell: Point;
  readonly marker: RelationType;
}

function endGlyph(type: RelationType, glyphs: GlyphSet, into: Dir): string | undefined {
  const unicode = glyphs.name === 'unicode';
  switch (type) {
    case 'aggregation':
      return unicode ? '◇' : 'O';
    case 'composition':
      return unicode ? '◆' : '*';
    case 'extension':
      return unicode ? sideOf({ up: '△', down: '▽', left: '◁', right: '▷' }, into) : 'T';
    case 'dependency':
      return sideOf(glyphs.head, into);
    case 'lollipop':
      return unicode ? '○' : 'o';
    case 'none':
      return undefined;
  }
}

export function markerKey(edges: readonly ClassEdgeView[], glyphs: GlyphSet): string[] {
  const descriptions = new Set<string>();
  for (const edge of edges) {
    for (const marker of [edge.startMarker, edge.endMarker]) {
      const symbol = endGlyph(marker, glyphs, INTO.left);
      const stroke = edge.line === 'solid' ? glyphs.solid.h : glyphs.dotted.h;
      if (marker === 'none') continue;
      const name = {
        aggregation: 'aggregation (whole)',
        composition: 'composition (owner)',
        lollipop: 'lollipop interface',
        extension: edge.line === 'solid' ? 'inheritance' : 'realization',
        dependency: edge.line === 'solid' ? 'association' : 'dependency',
      }[marker];
      descriptions.add(`${stroke}${symbol} ${name}`);
    }
  }
  return [...descriptions];
}

export interface Crossing extends Point {
  readonly edges: Set<ClassEdgeView>;
}

function trackCrossings(
  cells: readonly Point[],
  edge: ClassEdgeView,
  occupied: Map<string, ClassEdgeView>,
  crossings: Map<string, Crossing>
): void {
  for (const cell of cells) {
    // Repaired routes can leave the original layout bounds.
    const index = `${cell.x},${cell.y}`;
    const previous = occupied.get(index);
    if (previous && previous !== edge) {
      const crossing = crossings.get(index) ?? { ...cell, edges: new Set([previous]) };
      crossing.edges.add(edge);
      crossings.set(index, crossing);
    } else occupied.set(index, edge);
  }
}

export function drawEdges(
  canvas: Canvas,
  glyphs: GlyphSet,
  edges: readonly ClassEdgeView[],
  layout: LayoutModel,
  routes: ReadonlyMap<string, readonly Point[]>
): { ends: End[]; crossings: Crossing[] } {
  const occupied = new Map<string, ClassEdgeView>();
  const crossings = new Map<string, Crossing>();
  const ends: End[] = [];
  for (const edge of edges) {
    const placed = layout.edges.get(edge.layoutId);
    const cells = cellsOf(routes.get(edge.layoutId) ?? []);
    if (!placed || cells.length === 0) continue;
    trackCrossings(cells, edge, occupied, crossings);
    const source = INTO[placed.ports.source];
    const target = INTO[placed.ports.target];
    drawLineCells(canvas, glyphs, cells, source, target, {
      dotted: edge.line === 'dashed' ? glyphs.dotted : undefined,
    });
    ends.push(
      { cell: cells[0]!, into: source, marker: edge.startMarker },
      { cell: cells.at(-1)!, into: target, marker: edge.endMarker }
    );
  }
  const symbol = glyphs.name === 'unicode' ? '×' : 'x';
  for (const { x, y } of crossings.values()) canvas.set(x, y, symbol);
  return { ends, crossings: [...crossings.values()] };
}

export function endpoints(canvas: Canvas, glyphs: GlyphSet, ends: readonly End[]): void {
  for (const end of ends) {
    if (end.marker !== 'lollipop') tee(canvas, glyphs.tee, glyphs.name === 'unicode', end);
    const mark = endGlyph(end.marker, glyphs, end.into);
    if (mark) canvas.set(end.cell.x, end.cell.y, mark);
  }
}

export function endLabel(
  canvas: Canvas,
  write: LabelWriter,
  label?: MeasuredLabel,
  at?: Point
): void {
  if (!label || !at) return;
  const r = cellRect({ ...at, width: label.width, height: label.height });
  write(canvas, label, r.x, r.y, r.width);
}

/** Label independent paths sharing a cell by their final row and column (both one-based). */
export function crossingKey(
  crossings: readonly Crossing[],
  glyphs: GlyphSet,
  left: number,
  top: number
): string[] {
  const symbol = glyphs.name === 'unicode' ? '×' : 'x';
  return crossings.flatMap(({ x, y, edges }) =>
    [...edges].map((e) => {
      const label = e.relation?.label;
      const names = e.source.slice(2) + ' to ' + e.target.slice(2);
      return `${symbol} (${y - top + 1},${x - left + 1}) ${names}${label ? ' (' + label + ')' : ''}`;
    })
  );
}
