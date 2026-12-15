import { runCellWidths } from '@mermaid-js/shared/ascii/labels';
import type { TextRenderContext } from '@mermaid-js/core';
import { Canvas, drawBox, drawText, opposite, sideOf, type GlyphSet } from '@mermaid-js/core/ascii';
import { cellsOf, drawLineCells } from '@mermaid-js/shared/ascii';
import type { Point } from '@mermaid-js/core/layout';
import type { ArchitectureModel } from '../model.ts';
import type { Scene } from './geometry.ts';
import { lineWidth, widthOf, literal, type LabelRun, type Labels, type Lines } from './labels.ts';
import { borderCell, into } from './routes.ts';

interface Drawing {
  canvas: Canvas;
  ctx: TextRenderContext;
  glyphs: GlyphSet;
}

function text(d: Drawing, start: number, y: number, line: readonly LabelRun[]): void {
  const value = line.map((run) => run.text).join('');
  drawText(d.canvas, start, y, value);
  if (!d.ctx.styleCells) return;
  const widths = runCellWidths(line, value);
  let x = start;
  for (const [i, run] of line.entries()) {
    const w = widths[i]!;
    if (w) d.ctx.styleCells(x, y, w, { role: 'label', ...(run.style && { style: run.style }) });
    x += w;
  }
}

function boxes(d: Drawing, model: ArchitectureModel, scene: Scene): void {
  for (const n of [...model.groups, ...model.services]) {
    const r = scene.boxes.get(n.id)!;
    drawBox(d.canvas, d.glyphs, r);
    d.ctx.styleCells?.(r.x, r.y, r.width, { role: 'border' });
    d.ctx.styleCells?.(r.x, r.y + r.height - 1, r.width, { role: 'border' });
    for (let i = 1; i < r.height - 1; i++) {
      d.ctx.styleCells?.(r.x, r.y + i, 1, { role: 'border' });
      d.ctx.styleCells?.(r.x + r.width - 1, r.y + i, 1, { role: 'border' });
    }
  }
}

function serviceLabels(
  d: Drawing,
  model: ArchitectureModel,
  scene: Scene,
  labels: Map<string, Lines>
): void {
  for (const n of model.services) {
    const r = scene.boxes.get(n.id)!;
    const lines = labels.get(n.id)!;
    const top = r.y + Math.floor((r.height - lines.length) / 2);
    lines.forEach((line, i) =>
      text(d, r.x + Math.floor((r.width - lineWidth(line)) / 2), top + i, line)
    );
  }
}

function clear(canvas: Canvas, x: number, y: number, width: number, height: number): boolean {
  for (let row = 0; row < height; row++)
    for (let col = 0; col < width; col++) if (canvas.get(x + col, y + row) !== ' ') return false;
  return true;
}

function groupTitles(
  d: Drawing,
  model: ArchitectureModel,
  scene: Scene,
  labels: Map<string, Lines>,
  legend: LabelRun[][]
): void {
  for (const g of model.groups) {
    const r = scene.boxes.get(g.id)!;
    const lines = labels.get(g.id)!;
    const w = widthOf(lines);
    let at = r.x + 1;
    while (at + w < r.x + r.width) {
      if (clear(d.canvas, at, r.y + 1, w, lines.length)) break;
      at++;
    }
    if (at + w >= r.x + r.width) {
      legend.push(literal(`group ${g.id} (${r.x},${r.y})`), ...lines.map((line) => [...line]));
      continue;
    }
    lines.forEach((line, i) => text(d, at, r.y + 1 + i, line));
  }
}

function edgeName(id: string, side: string, frame: boolean): string {
  return `${frame ? 'group ' : ''}${id}.${side}`;
}

/** One route per key, including every authored edge occurrence even when the cells coincide. */
function edgeKey(model: ArchitectureModel, scene: Scene, i: number, labels: Lines): LabelRun[][] {
  const e = model.edges[i]!;
  const { source: a, target: b } = scene.ends[i]!;
  const line = literal(
    `[${i + 1}] ${edgeName(a.id, a.side, a.border)} ${e.lhsInto ? '<' : ''}--${e.rhsInto ? '>' : ''} ${edgeName(b.id, b.side, b.border)}`
  );
  if (!labels.length) return [line];
  return [
    [...line, ...literal('  '), ...labels[0]!],
    ...labels.slice(1).map((l) => [...literal('    '), ...l]),
  ];
}

function trimMargin(scene: Scene, routes: Map<string, Point[]>): void {
  let left = Infinity,
    top = Infinity;
  for (const r of scene.boxes.values()) {
    left = Math.min(left, r.x);
    top = Math.min(top, r.y);
  }
  for (const path of routes.values())
    for (const p of path) {
      left = Math.min(left, p.x);
      top = Math.min(top, p.y);
    }
  for (const [id, r] of scene.boxes) scene.boxes.set(id, { ...r, x: r.x - left, y: r.y - top });
  for (const [id, path] of routes)
    routes.set(
      id,
      path.map((p) => ({ x: p.x - left, y: p.y - top }))
    );
}

/** Leftmost cell of a straight interior run, regardless of the authored route direction. */
function markerLeft(d: Drawing, path: Point[], at: number, length: number): number | undefined {
  const { x, y } = path[at]!;
  if (length === 1 && d.canvas.get(x, y) === d.glyphs.solid.v) return x;
  const dx = path[at + 1]!.x < x ? -1 : 1;
  for (let k = 0; k < length; k++) {
    const cell = path[at + k]!;
    if (cell.x !== x + k * dx || cell.y !== y || d.canvas.get(cell.x, y) !== d.glyphs.solid.h)
      return undefined;
  }
  return dx > 0 ? x : x - length + 1;
}

function markRoute(d: Drawing, path: Point[], i: number): void {
  const marker = String(i + 1);
  const mid = Math.floor(path.length / 2);
  for (let offset = 0; offset < path.length; offset++) {
    const at = (mid + offset) % path.length;
    if (at === 0 || at + marker.length > path.length - 1) continue;
    const left = markerLeft(d, path, at, marker.length);
    if (left === undefined) continue;
    const y = path[at]!.y;
    drawText(d.canvas, left, y, marker);
    d.ctx.styleCells?.(left, y, marker.length, { role: 'connector', series: i });
    return;
  }
}

export function drawArchitecture(
  model: ArchitectureModel,
  scene: Scene,
  { labels, edgeLabels }: Labels,
  routes: Map<string, Point[]>,
  glyphs: GlyphSet,
  ctx: TextRenderContext
): string {
  const d = { canvas: new Canvas(0, 0, undefined, ctx.limits.maxLayoutWork), ctx, glyphs };
  trimMargin(scene, routes);
  boxes(d, model, scene);
  const paths: Point[][] = [];
  const legend: LabelRun[][] = [];
  model.edges.forEach((e, i) => {
    const path = cellsOf(routes.get(e.astId) ?? []);
    paths.push(path);
    const { source: a, target: b } = scene.ends[i]!;
    drawLineCells(d.canvas, glyphs, path, into(a), into(b));
    for (const p of path) ctx.styleCells?.(p.x, p.y, 1, { role: 'connector', series: i });
    for (const [p, end, arrow] of [
      [path[0], a, e.lhsInto],
      [path.at(-1), b, e.rhsInto],
    ] as const) {
      if (!p) continue;
      const at = borderCell(p, end);
      const old = d.canvas.get(at.x, at.y);
      if (old !== ' ') d.canvas.set(at.x, at.y, sideOf(glyphs.tee, opposite(into(end))));
      if (arrow) d.canvas.set(p.x, p.y, sideOf(glyphs.head, into(end)));
    }
    legend.push(...edgeKey(model, scene, i, edgeLabels[i]!));
  });
  groupTitles(d, model, scene, labels, legend);
  paths.forEach((path, i) => markRoute(d, path, i));
  for (const j of model.junctions) {
    const r = scene.boxes.get(j.id)!;
    const mark = glyphs.name === 'ascii' ? '*' : '●';
    d.canvas.set(r.x, r.y, mark);
    ctx.styleCells?.(r.x, r.y, 1, { role: 'connector' });
    legend.push(literal(`${mark} ${j.id} (${r.x},${r.y})`));
  }
  serviceLabels(d, model, scene, labels);
  const first = d.canvas.rows + 1;
  legend.forEach((line, i) => text(d, 0, first + i, line));
  return d.canvas.toString();
}
