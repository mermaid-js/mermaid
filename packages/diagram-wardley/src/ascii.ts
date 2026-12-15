import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, Canvas, CellBudget, cellWidth, type GlyphSet } from '@mermaid-js/core/ascii';
import { asciiDropped, glyphSetOf, warnTextAccessibility } from '@mermaid-js/shared/ascii';
import { ChartEmphasis } from '@mermaid-js/shared/ascii/chart';
import { drawMeasuredLabel, drawOwnedText, TextColours } from '@mermaid-js/shared/ascii/labels';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type { WardleyLayout, Point } from './layout/types.ts';
import type { WardleyModel, WardleyFlow, WardleyLink } from './model.ts';
import { LegendRows } from './ascii/legend.ts';
import {
  measureLabel,
  marksOf,
  groupMarks,
  type Group,
  type Reference,
} from './ascii/positions.ts';

type Owner = Omit<StyledTextRun, 'text'>;
interface Drawing {
  canvas: Canvas;
  glyph: GlyphSet;
  legend: LegendRows;
  color(name: string, ast?: string): string | undefined;
  refs: Map<string, Reference>;
  nodes: Map<string, Reference>;
  row: number;
  crossings: Point[];
}
function ink(d: Drawing, name: string, ast?: string): StyledTextRun['style'] {
  const c = d.color(name, ast);
  return c ? { foreground: c } : undefined;
}
function put(
  d: Drawing,
  x: number,
  y: number,
  text: string,
  role: Owner['role'],
  style?: StyledTextRun['style']
) {
  const owner = { ...(role && { role }), ...(style && { style }) };
  if (y >= d.legend.start) drawOwnedText(d.legend.row(y), x, 0, text, owner);
  else drawOwnedText(d.canvas, x, y, text, owner);
}
function label(
  d: Drawing,
  x: number,
  y: number,
  text: MeasuredLabel,
  color: string,
  ast?: string
): number {
  const style = ink(d, color, ast);
  if (y >= d.legend.start) return d.legend.label(x, y, text, style);
  return drawMeasuredLabel(d.canvas, text, x, y, undefined, style);
}
/** A crossing is traversable along each independent route, never a four-way junction. */
function routeCell(d: Drawing, x: number, y: number, glyph: string, across: boolean): void {
  const cross = d.glyph.name === 'ascii' ? 'x' : '╪';
  const previous = d.canvas.get(x, y);
  const direction = across ? 'v' : 'h';
  if (
    previous === cross ||
    previous === d.glyph.solid[direction] ||
    previous === d.glyph.dotted[direction]
  ) {
    d.canvas.set(x, y, cross);
    if (previous !== cross) d.crossings.push({ x, y });
  } else d.canvas.draw(x, y, glyph);
}
function path(d: Drawing, a: Point, b: Point, dashed: boolean, color: string): void {
  const g = dashed ? d.glyph.dotted : d.glyph.solid;
  const style = ink(d, color);
  if (d.canvas.ownership) d.canvas.ownership.owner = { role: 'connector', ...(style && { style }) };
  for (let x = Math.min(a.x, b.x) + 1; x < Math.max(a.x, b.x); x++) routeCell(d, x, a.y, g.h, true);
  for (let y = Math.min(a.y, b.y) + 1; y < Math.max(a.y, b.y); y++)
    routeCell(d, b.x, y, g.v, false);
  if (a.x !== b.x && a.y !== b.y) {
    const sides = a.y < b.y ? { left: g.tl, right: g.tr } : { left: g.bl, right: g.br };
    const turn = a.x < b.x ? sides.right : sides.left;
    d.canvas.draw(b.x, a.y, turn);
  }
}
/** Put a head in the cell touching an endpoint. Its last segment determines its direction. */
function arrow(d: Drawing, from: Point, to: Group, horizontal: boolean, color: string): void {
  const dx = Math.sign(to.x - from.x),
    dy = Math.sign(to.y - from.y);
  if (horizontal && dx)
    put(
      d,
      dx > 0 ? to.x - 1 : to.x + to.key.length,
      to.y,
      dx > 0 ? d.glyph.head.right : d.glyph.head.left,
      'connector',
      ink(d, color)
    );
  else if (dy)
    put(
      d,
      to.x,
      to.y - dy,
      dy > 0 ? d.glyph.head.down : d.glyph.head.up,
      'connector',
      ink(d, color)
    );
}
function heads(d: Drawing, a: Group, b: Group, flow: WardleyFlow | undefined): void {
  if (flow !== 'backward') arrow(d, a, b, a.y === b.y, 'wardleyLinkStroke');
  if (flow && flow !== 'forward') arrow(d, b, a, a.x !== b.x, 'wardleyLinkStroke');
}
function linkMark(link: WardleyLink): string {
  if (link.flow)
    return ({ forward: '+>', backward: '+<', bidirectional: '+<>' } as const)[link.flow];
  return link.dashed ? '-.->' : '->';
}
function links(
  d: Drawing,
  model: WardleyModel,
  layout: WardleyLayout,
  ctx: TextRenderContext,
  emphasis: ChartEmphasis
): void {
  const drawn = new Map(layout.links.map((l) => [l.ast, l.label?.label]));
  // The text key can also show an authored child-to-parent link inside a pipeline box.
  const parents = new Map(
    model.pipelines.flatMap((p) => p.componentIds.map((id) => [id, p.nodeId] as const))
  );
  for (const l of model.links) {
    if (!drawn.has(l.astId) && parents.get(l.source) !== l.target) continue;
    const a = d.nodes.get(l.source);
    const b = d.nodes.get(l.target);
    if (!a || !b) continue;
    path(d, a.group, b.group, l.dashed, 'wardleyLinkStroke');
    heads(d, a.group, b.group, l.flow);
    const text = a.key + ' ' + linkMark(l) + ' ' + b.key;
    put(d, 0, d.row, text, 'connector', ink(d, 'wardleyLinkStroke', l.astId));
    const measured = drawn.get(l.astId) ?? (l.drawn && measureLabel(l.drawn, layout, ctx));
    emphasis.check(l.astId, measured);
    d.row += measured
      ? label(d, cellWidth(text) + 2, d.row, measured, 'wardleyComponentLabelColor', l.astId)
      : 1;
  }
}
function evolutions(d: Drawing, model: WardleyModel): void {
  for (const trend of model.trends) {
    const source = d.nodes.get(trend.nodeId);
    const dest = d.refs.get(trend.astId);
    if (!source || !dest) continue;
    path(d, source.group, dest.group, true, 'wardleyEvolutionStroke');
    arrow(d, source.group, dest.group, true, 'wardleyEvolutionStroke');
    put(
      d,
      0,
      d.row++,
      'Evolve ' + source.key + ' -> ' + dest.key,
      'connector',
      ink(d, 'wardleyEvolutionStroke', trend.astId)
    );
  }
}
function axes(d: Drawing, layout: WardleyLayout, width: number, top: number, bottom: number): void {
  const g = d.glyph;
  label(d, 0, top - 1, layout.axes.yLabel.label, 'wardleyAxisTextColor');
  for (let y = top; y <= bottom; y++) put(d, 0, y, g.solid.v, 'axis', ink(d, 'wardleyAxisColor'));
  put(
    d,
    0,
    bottom + 1,
    g.solid.bl + g.solid.h.repeat(width - 2) + g.head.right,
    'axis',
    ink(d, 'wardleyAxisColor')
  );
  d.row = bottom + 2;
  d.row += label(d, 0, d.row, layout.axes.xLabel.label, 'wardleyAxisTextColor');
  for (const stage of layout.stages) {
    const pct = (n: number) =>
      Math.round(((n - layout.chart.x) / layout.chart.width) * 10000) / 100;
    const span = pct(stage.start) + '%-' + pct(stage.end) + '%  ';
    put(d, 0, d.row, span, 'axis', ink(d, 'wardleyAxisColor'));
    d.row += label(d, span.length, d.row, stage.label.label, 'wardleyAxisTextColor');
  }
}
function key(d: Drawing, ref: Reference): void {
  const m = ref.mark;
  const pct = (n: number) => String(Number(n.toPrecision(15)));
  const at = ref.key + '  [' + pct(m.y) + ', ' + pct(m.x) + ']  ';
  put(d, 0, d.row, at, 'label', ink(d, m.style, m.id));
  const h = label(d, at.length, d.row, m.label, 'wardleyComponentLabelColor', m.id);
  put(d, at.length + m.label.width + 2, d.row, '(' + m.kind + ')', 'label');
  d.row += h;
}
function pipelineRows(d: Drawing, model: WardleyModel): void {
  for (const p of model.pipelines) {
    const parent = d.nodes.get(p.nodeId);
    if (!parent) continue;
    const names = p.componentIds.flatMap((id) => {
      const n = d.nodes.get(id);
      return n
        ? [
            n.key +
              ' ' +
              n.mark.label.lines
                .flat()
                .map((r) => r.text)
                .join(''),
          ]
        : [];
    });
    put(d, 0, d.row++, 'Pipeline ' + parent.key + '  ' + names.join(', '), 'connector');
  }
}
export function ascii(model: WardleyModel, layout: WardleyLayout, ctx: TextRenderContext): string {
  warnTextAccessibility(model, ctx);
  const { maxWidth = 52 } = asciiOptions(ctx.config);
  const width = Math.max(8, Math.min(52, maxWidth));
  const top = (layout.title?.label.lines.length ?? 0) + 1;
  const rows = 12;
  const { groups, refs } = groupMarks(marksOf(model, layout, ctx), width, top, rows);
  const budget = new CellBudget(ctx.limits.maxLayoutWork);
  const colours = new TextColours(ctx);
  const d: Drawing = {
    canvas: new Canvas(0, 0, ctx.styleCells, budget),
    glyph: glyphSetOf(ctx.config),
    legend: new LegendRows(top + rows + 2, ctx.styleCells, budget),
    color: (name, ast) => colours.theme(name, ast, 'wardley'),
    refs,
    nodes: new Map(model.nodes.map((n) => [n.id, refs.get(n.astId)!])),
    row: 0,
    crossings: [],
  };
  if (layout.title)
    label(d, 0, 0, layout.title.label, 'wardleyComponentLabelColor', model.titleAstId);
  axes(d, layout, width, top, top + rows);
  const emphasis = new ChartEmphasis(ctx);
  for (const ref of refs.values()) {
    key(d, ref);
    emphasis.check(ref.mark.id, ref.mark.label);
  }

  for (const stage of layout.stages) emphasis.check(model.evolution?.astId, stage.label.label);
  emphasis.check(model.titleAstId, layout.title?.label);
  links(d, model, layout, ctx, emphasis);
  emphasis.finish();
  evolutions(d, model);
  pipelineRows(d, model);
  for (const g of groups.values())
    put(d, g.x, g.y, g.key, 'series', ink(d, g.marks[0]!.style, g.marks[0]!.id));
  const cross = d.glyph.name === 'ascii' ? 'x' : '╪';
  if (d.crossings.some(({ x, y }) => d.canvas.get(x, y) === cross))
    put(d, 0, d.row++, cross + '  Crossing (separate links)', 'connector');
  const offsets = model.nodes
    .filter((n) => n.labelOffsetX !== undefined || n.labelOffsetY !== undefined)
    .map((n) => n.astId);
  if (offsets.length) ctx.warn(asciiDropped('layout', offsets, 'pixel label offsets'));
  colours.finish();
  d.canvas.ownership?.finish(0, 0, []);
  return d.canvas.toString() + '\n' + d.legend.toString();
}
