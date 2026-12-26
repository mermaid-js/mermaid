import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import {
  asciiOptions,
  Canvas,
  cellWidth,
  checkCellWork,
  drawBox,
  type CellRect,
  type GlyphSet,
} from '@mermaid-js/core/ascii';
import { layoutLabel, Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { glyphSetOf, warnTextAccessibility } from '@mermaid-js/shared/ascii';
import { ChartEmphasis } from '@mermaid-js/shared/ascii/chart';
import { drawMeasuredLabel, drawOwnedText, TextColours } from '@mermaid-js/shared/ascii/labels';
import { domainTitle } from './domains.ts';
import type { CynefinLayout } from './layout/types.ts';
import type { CynefinDomainName, CynefinModel } from './model.ts';

interface Domain {
  name: CynefinDomainName;
  ast?: string;
  lineIds: (string | undefined)[];
  lines: MeasuredLabel[];
  width: number;
  height: number;
}
interface Drawing {
  canvas: Canvas;
  glyph: GlyphSet;
  color(name: string, ast?: string): string | undefined;
}
function domainsOf(
  model: CynefinModel,
  layout: CynefinLayout,
  ctx: TextRenderContext,
  emphasis: ChartEmphasis
): Map<CynefinDomainName, Domain> {
  const { maxWidth, charset } = asciiOptions(ctx.config);
  const target = maxWidth ? Math.max(1, Math.floor((maxWidth - 7) / 2)) : Infinity;
  const groups = new Map(model.domains.map((d) => [d.name, d]));
  return new Map(
    layout.labels.map((heading) => {
      const name = heading.domain;
      const domain = groups.get(name);
      const lineIds = [domain?.ast];
      const lines = [heading.text];
      for (const subtitle of layout.subtitles.filter((s) => s.domain === name)) {
        const raw = subtitle.text.lines
          .flat()
          .map((r) => r.text)
          .join('');
        const text = charset === 'ascii' ? raw.replaceAll('→', '->') : raw;
        lineIds.push(domain?.ast);
        lines.push(
          layoutLabel(text, layout.fonts.subtitle, target, ctx.measurer, {
            style: Style.Italic,
            keepWords: true,
          })
        );
      }
      for (const item of domain?.items ?? []) {
        const raw = item.markdown ? item.label.slice(1, -1) : item.label;
        const source = readLabel(raw, { markdown: item.markdown }, ctx);
        const measured = layoutLabel(source.text, layout.fonts.item, target, ctx.measurer, {
          ...source,
          ...(ctx.inline && { inline: ctx.inline }),
          keepWords: true,
        });
        emphasis.check(item.ast, measured);
        lines.push(measured);
        lineIds.push(item.ast);
      }
      const width = lines.reduce((w, s) => Math.max(w, s.width), 0) + 4;
      const height = lines.reduce((h, s) => h + Math.max(1, s.lines.length), 2);
      return [name, { name, ast: domain?.ast, lineIds, lines, width, height }];
    })
  );
}

function drawDomain(d: Drawing, domain: Domain, rect: CellRect): void {
  const { canvas } = d;
  const background = d.color('cynefin' + domainTitle(domain.name) + 'Bg', domain.ast);
  const border = d.color('cynefinBoundaryColor', domain.ast);
  const base: StyledTextRun['style'] = background ? { background } : {};
  if (canvas.ownership) {
    for (let y = rect.y + 1; y < rect.y + rect.height - 1; y++)
      canvas.ownership.mark(rect.x + 1, y, rect.width - 2, { role: 'fill', style: base });
    canvas.ownership.owner = { role: 'border', ...(border && { style: { foreground: border } }) };
  }
  drawBox(canvas, d.glyph, rect);
  let y = rect.y + 1;
  for (const [i, line] of domain.lines.entries()) {
    const x = rect.x + Math.floor((rect.width - line.width) / 2);
    const foreground = d.color(
      i === 0 ? 'cynefinLabelColor' : 'cynefinTextColor',
      domain.lineIds[i]
    );
    y += drawMeasuredLabel(canvas, line, x, y, undefined, {
      ...base,
      ...(foreground && { foreground }),
    });
  }
}

function pair(d: Drawing, left: Domain, right: Domain, width: number, y: number): number {
  const height = Math.max(left.height, right.height);
  drawDomain(d, left, { x: 0, y, width, height });
  drawDomain(d, right, { x: width - 1, y, width, height });
  return y + height - 1;
}
function transitions(d: Drawing, model: CynefinModel, layout: CynefinLayout, top: number): void {
  let row = top;
  const arrow = d.glyph.name === 'ascii' ? ' -> ' : ' → ';
  model.transitions.forEach((t, i) => {
    const foreground = d.color('cynefinArrowColor', t.ast);
    const from = domainTitle(t.from),
      to = domainTitle(t.to);
    drawOwnedText(d.canvas, 0, row, from, { role: 'label' });
    drawOwnedText(d.canvas, from.length, row, arrow, {
      role: 'connector',
      ...(foreground && { style: { foreground } }),
    });
    drawOwnedText(d.canvas, from.length + cellWidth(arrow), row, to, { role: 'label' });
    const placed = layout.transitions[i]?.label;
    if (placed)
      row += drawMeasuredLabel(d.canvas, placed.text, cellWidth(from + arrow + to) + 2, row);
    else row++;
  });
}
function checkDrawingSize(
  model: CynefinModel,
  layout: CynefinLayout,
  domains: Map<CynefinDomainName, Domain>,
  width: number,
  glyph: GlyphSet,
  maxWork: number
): void {
  const height = (a: CynefinDomainName, b: CynefinDomainName) =>
    Math.max(domains.get(a)!.height, domains.get(b)!.height);
  let rows =
    (layout.title?.text.lines.length ?? 0) +
    height('complex', 'complicated') +
    domains.get('confusion')!.height +
    height('chaotic', 'clear') -
    2;
  let columns = Math.max(2 * width - 1, layout.title?.text.width ?? 0);
  model.transitions.forEach((transition, i) => {
    const label = layout.transitions[i]?.label?.text;
    const prefix =
      domainTitle(transition.from).length +
      (glyph.name === 'ascii' ? 4 : 3) +
      domainTitle(transition.to).length;
    columns = Math.max(columns, prefix + (label ? 2 + label.width : 0));
    rows += label?.lines.length ?? 1;
  });
  checkCellWork(columns * rows, maxWork);
}

export function ascii(model: CynefinModel, layout: CynefinLayout, ctx: TextRenderContext): string {
  warnTextAccessibility(model, ctx);
  const colours = new TextColours(ctx);
  const d: Drawing = {
    canvas: new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork),
    glyph: glyphSetOf(ctx.config),
    color: (name, ast) => colours.theme(name, ast, 'cynefin'),
  };
  const emphasis = new ChartEmphasis(ctx);
  emphasis.title(layout.title?.text);
  const domains = domainsOf(model, layout, ctx, emphasis);
  const middle = domains.get('confusion')!;
  const width = Math.max(
    ...layout.quadrants.map((q) => domains.get(q.name)!.width),
    Math.ceil((middle.width + 1) / 2)
  );
  checkDrawingSize(model, layout, domains, width, d.glyph, ctx.limits.maxLayoutWork);
  const top = layout.title ? drawMeasuredLabel(d.canvas, layout.title.text, 0, 0) : 0;
  let y = pair(d, domains.get('complex')!, domains.get('complicated')!, width, top);
  drawDomain(d, middle, {
    x: Math.floor((2 * width - 1 - middle.width) / 2),
    y,
    width: middle.width,
    height: middle.height,
  });
  y += middle.height - 1;
  y = pair(d, domains.get('chaotic')!, domains.get('clear')!, width, y);
  transitions(d, model, layout, y + 1);
  for (const t of layout.transitions) emphasis.check(t.ast, t.label?.text);
  emphasis.finish();
  colours.finish();
  d.canvas.ownership?.finish(0, 0, []);
  return d.canvas.toString();
}
