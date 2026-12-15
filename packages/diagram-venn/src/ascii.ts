import { TextColours } from '@mermaid-js/shared/ascii/labels';
import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, cellWidth, checkCellWork } from '@mermaid-js/core/ascii';
import { layoutLabel, type FontKey, type MeasuredLabel } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import { parseColor } from '@mermaid-js/core/theme';
import { ChartEmphasis, ChartGrid } from '@mermaid-js/shared/ascii/chart';
import { vennStyles } from './layout/styles.ts';
import type { VennLayout } from './layout/types.ts';
import { idsKey, setIdOf, type VennModel } from './model.ts';
import { formatSize, laidOutSize } from './sizes.ts';

type Styles = ReturnType<typeof vennStyles>;
interface Text {
  label: MeasuredLabel;
  ink: string | undefined;
}
interface Row extends Text {
  members: readonly string[];
  size: string;
  notes: Text[];
  fill: string | undefined;
}
function color(
  style: Readonly<Record<string, string>> | undefined,
  key: string
): string | undefined {
  const c = style?.[key];
  return c && parseColor(c) ? c : undefined;
}

function measured(
  raw: string,
  markdown: boolean | undefined,
  font: FontKey,
  ctx: TextRenderContext
): MeasuredLabel {
  const source = readLabel(markdown ? raw.slice(1, -1) : raw, { markdown: Boolean(markdown) }, ctx);
  return layoutLabel(source.text, font, Infinity, ctx.measurer, {
    ...source,
    ...(ctx.inline && { inline: ctx.inline }),
  });
}
function tableRows(
  model: VennModel,
  layout: VennLayout,
  styles: Styles | undefined,
  ctx: TextRenderContext,
  emphasis: ChartEmphasis,
  colours: TextColours
): Row[] {
  const ink = (ast: string) => colours.theme('vennSetTextColor', ast);
  const rows: Row[] = [];
  const regions = new Map<string, Row>();
  for (const s of model.subsets) {
    const key = idsKey(s.sets);
    const style = styles?.get(key);
    const row: Row = {
      members: s.sets,
      label: measured(s.label ?? s.sets.join(' + '), s.markdown, layout.fonts.label, ctx),
      ink: color(style, 'color') ?? ink(s.ast),
      fill: color(style, 'fill'),
      size: s.defaultSize
        ? formatSize(laidOutSize(s.size)) + ' (default)'
        : String(laidOutSize(s.size)),
      notes: [],
    };
    emphasis.check(s.ast, row.label);
    rows.push(row);
    if (!regions.has(key)) regions.set(key, row);
  }
  for (const n of model.textNodes) {
    const key = idsKey(n.sets);
    let r = regions.get(key);
    if (!r) {
      // A note may name an inferred pair with no declared quantity.
      r = {
        members: n.sets,
        label: measured(n.sets.join(' + '), false, layout.fonts.label, ctx),
        ink: ink(n.ast),
        fill: undefined,
        size: '',
        notes: [],
      };
      rows.push(r);
      regions.set(key, r);
    }
    const note: Text = {
      label: measured(n.label ?? n.id, n.markdown, layout.fonts.text, ctx),
      ink: color(styles?.get(idsKey([n.id])), 'color') ?? ink(n.ast),
    };
    emphasis.check(n.ast, note.label);
    r.notes.push(note);
  }
  return rows;
}
interface Column {
  fillInk: boolean;
  x: number;
  index: number;
  ink: string | undefined;
}
function writeRows(
  grid: ChartGrid,
  rows: Row[],
  columns: Map<string, Column>,
  offsets: { sizeX: number; noteX: number },
  top: number,
  mark: string
): void {
  const { sizeX, noteX } = offsets;
  let y = top;
  for (const r of rows) {
    let bottom = grid.label(0, y, r.label, undefined, r.ink);
    for (const id of r.members) {
      const col = columns.get(id);
      if (!col) continue;
      const style: StyledTextRun['style'] = {
        ...(col.ink && !(col.fillInk && r.fill) && { foreground: col.ink }),
        ...(r.fill && { background: r.fill }),
      };
      grid.write(col.x, y, mark, 'series', col.index, style);
    }
    grid.write(sizeX, y, r.size, 'label');
    let noteY = y;
    for (const note of r.notes) noteY = grid.label(noteX, noteY, note.label, undefined, note.ink);
    bottom = Math.max(bottom, noteY);
    y = Math.max(y + 1, bottom);
  }
}

function collectLostStyles(model: VennModel, ctx: TextRenderContext, colours: TextColours): void {
  const regions = new Set(model.subsets.map((s) => idsKey(s.sets)));
  const notes = new Set(model.textNodes.map((n) => idsKey([n.id])));
  const lost = model.styles.filter((s) => {
    if (!ctx.styleCells) return true;
    const target = idsKey(s.targets);
    const region = regions.has(target);
    return Object.keys(s.properties).some((key) => {
      if (!color(s.properties, key)) return true;
      if (key === 'color') return !region && !notes.has(target);
      if (key === 'fill') return !region;
      return key !== 'stroke' || !region || s.targets.length !== 1;
    });
  });
  for (const entry of lost) colours.lose(entry.ast);
}

export function ascii(model: VennModel, layout: VennLayout, ctx: TextRenderContext): string {
  const grid = new ChartGrid(ctx.styleCells, ctx.limits.maxLayoutWork);
  const colours = new TextColours(ctx);
  const titles = ctx.ast?.children?.filter((node) => node.type === 'Title');
  const titleY = layout.title
    ? grid.label(
        0,
        0,
        layout.title.text,
        undefined,
        colours.theme('vennTitleTextColor', titles?.at(-1)?.id)
      )
    : 0;
  const styles = ctx.styleCells ? vennStyles(model) : undefined;
  const emphasis = new ChartEmphasis(ctx);
  emphasis.title(layout.title?.text);
  const rows = tableRows(model, layout, styles, ctx, emphasis, colours);
  emphasis.finish();
  collectLostStyles(model, ctx, colours);
  if (!rows.length) {
    colours.finish();
    return grid.toString();
  }
  const columns = new Map<string, Column>();
  grid.write(0, titleY, 'Region', 'axis');
  let x = rows.reduce((w, r) => Math.max(w, r.label.width), 6) + 2;
  let headerEnd = titleY + 1;
  for (const entry of model.subsets) {
    const id = setIdOf(entry);
    if (id === undefined || columns.has(id)) continue;
    const index = columns.size;
    const style = styles?.get(idsKey([id]));
    const stroke = color(style, 'stroke');
    const fill = color(style, 'fill');
    columns.set(id, {
      fillInk: !stroke && !!fill,
      x,
      index,
      ink: stroke ?? fill ?? colours.theme('venn' + String(1 + (index % 8)), entry.ast),
    });
    const label = measured(id, !entry.label && entry.markdown, layout.fonts.label, ctx);
    headerEnd = Math.max(headerEnd, grid.label(x, titleY, label, index, color(style, 'color')));
    x += Math.max(1, label.width) + 2;
  }
  grid.write(x, titleY, 'Size', 'axis');
  const noteX = x + rows.reduce((w, r) => Math.max(w, cellWidth(r.size)), 4) + 2;
  if (rows.some((r) => r.notes.length)) grid.write(noteX, titleY, 'Text', 'axis');
  const matrixRows = rows.reduce(
    (height, r) =>
      height +
      Math.max(
        1,
        r.label.lines.length,
        r.notes.reduce((n, note) => n + note.label.lines.length, 0)
      ),
    headerEnd
  );
  checkCellWork((x + 4) * matrixRows, ctx.limits.maxLayoutWork);
  writeRows(
    grid,
    rows,
    columns,
    { sizeX: x, noteX },
    headerEnd,
    asciiOptions(ctx.config).charset === 'ascii' ? 'x' : '●'
  );
  colours.finish();
  return grid.toString();
}
