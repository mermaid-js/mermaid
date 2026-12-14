import type { TextRenderContext, StyledTextRun } from '@mermaid-js/core';
import { Canvas, cellWidth, drawText } from '@mermaid-js/core/ascii';
import { checkStyle } from '@mermaid-js/core/svg';
import { parseColor } from '@mermaid-js/core/theme';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { droppedFeatures, glyphSetOf } from '@mermaid-js/shared/ascii';
import { timeFormat } from './dates/index.ts';
import type { GanttBar, GanttLayout } from './layout/types.ts';
import type { GanttModel } from './model.ts';

type Owner = Omit<StyledTextRun, 'text'>;

function put(canvas: Canvas, x: number, y: number, text: string, owner: Owner): void {
  if (canvas.ownership) canvas.ownership.owner = owner;
  drawText(canvas, x, y, text);
}

function label(canvas: Canvas, measured: MeasuredLabel, y: number): number {
  measured.lines.forEach((runs, i) => {
    let x = 0;
    for (const run of runs) {
      if (canvas.ownership) {
        const bold = Boolean(run.style & Style.Bold);
        const italic = Boolean(run.style & Style.Italic);
        canvas.ownership.owner = {
          role: 'label',
          ...(bold || italic ? { style: { bold, italic } } : {}),
        };
      }
      x = drawText(canvas, x, y + i, run.text);
    }
  });
  return Math.max(1, measured.lines.length);
}

function status(bar: GanttBar): string {
  const tags = [
    bar.done && 'done',
    bar.active && 'active',
    bar.crit && 'critical',
    bar.milestone && 'milestone',
    bar.kind === 'vert' && 'vertical',
  ].filter(Boolean);
  return tags.length ? ' [' + tags.join(', ') + ']' : '';
}

function todayStyle(model: GanttModel, laid: GanttLayout, ctx: TextRenderContext): Owner {
  const drops = droppedFeatures(
    {
      link: 'links and callbacks',
      accessibility: 'accessibility metadata',
      style: 'today marker styles',
    },
    { link: ['Click'], accessibility: ['AccTitle', 'AccDescr'] }
  );
  let foreground: string | undefined;
  if (laid.today?.style) {
    const checked = checkStyle(laid.today.style.split(','), (warning) => ctx.warn(warning));
    const stroke = checked.shape.stroke;
    if (typeof stroke === 'string' && parseColor(stroke)) foreground = stroke;
    if (
      !ctx.styleCells ||
      !foreground ||
      Object.keys(checked.shape).some((k) => k !== 'stroke') ||
      Object.keys(checked.text).length
    ) {
      let id: string | undefined;
      for (const n of ctx.ast?.children ?? []) {
        if (n.type === 'Setting' && 'setting' in n && n.setting === 'todayMarker') id = n.id;
      }
      drops.add('style', id);
    }
  }
  for (const click of model.clicks) drops.add('link', click.ast);
  for (const w of drops.warnings(ctx.ast)) ctx.warn(w);
  return { role: 'axis', ...(foreground && { style: { foreground } }) };
}

interface Scale {
  readonly left: number;
  readonly width: number;
  readonly stacked: boolean;
  column(time: number): number;
}

function scaleOf(laid: GanttLayout, budget: number): Scale {
  let labelWidth = laid.today ? 5 : 0;
  for (const bar of laid.bars)
    labelWidth = Math.max(labelWidth, bar.label.text.width + status(bar).length);
  if (laid.excludes.length) labelWidth = Math.max(labelWidth, 8);
  const stacked = budget - labelWidth < 14;
  const left = stacked ? 0 : labelWidth + 2;
  const tickWidth = laid.bottomAxis.ticks.reduce((n, t) => Math.max(n, cellWidth(t.label)), 1);
  const width = Math.max(2, Math.min(64, budget - left - tickWidth + 1));
  const { start, end } = laid.domain!;
  const column = (time: number) => {
    const fraction = end === start ? 0.5 : (time - start) / (end - start);
    return left + Math.round(Math.min(1, Math.max(0, fraction)) * (width - 1));
  };
  return { left, width, stacked, column };
}

function axis(
  canvas: Canvas,
  laid: GanttLayout,
  scale: Scale,
  y: number,
  ctx: TextRenderContext
): void {
  const glyphs = glyphSetOf(ctx.config);
  const owner = { role: 'axis' } as const;
  put(canvas, scale.left, y + 1, glyphs.solid.h.repeat(scale.width), owner);
  let next = scale.left;
  const ticks = laid.bottomAxis.ticks;
  const fallback = () =>
    [...new Set([laid.domain!.start, laid.domain!.end])].map((time) => ({
      time,
      label: timeFormat('%Y-%m-%d', new Date(time)),
    }));
  for (const tick of ticks.length ? ticks : fallback()) {
    const x = scale.column(tick.time);
    if (x < next) continue;
    put(canvas, x, y, tick.label, owner);
    put(canvas, x, y + 1, glyphs.tee.up, owner);
    next = x + cellWidth(tick.label) + 1;
  }
}

/** Local schedule times, including sub-day precision only where it was used. */
function scheduledTime(time: number): string {
  const d = new Date(time);
  if (d.getMilliseconds()) return timeFormat('%Y-%m-%d %H:%M:%S.%L', d);
  if (d.getSeconds()) return timeFormat('%Y-%m-%d %H:%M:%S', d);
  if (d.getMinutes() || d.getHours()) return timeFormat('%Y-%m-%d %H:%M', d);
  return timeFormat('%Y-%m-%d', d);
}

function barRow(
  canvas: Canvas,
  bar: GanttBar,
  scale: Scale,
  y: number,
  ctx: TextRenderContext,
  series: number
): number {
  const count = label(canvas, bar.label.text, y);
  const statusText = status(bar);
  const last = y + count - 1;
  if (statusText)
    put(canvas, bar.label.text.widths[count - 1] ?? 0, last, statusText, { role: 'label' });
  const row = scale.stacked ? last + 1 : y;
  const glyphs = glyphSetOf(ctx.config);
  const start = scale.column(bar.milestone ? bar.start + (bar.end - bar.start) / 2 : bar.start);
  const end = scale.column(bar.renderEnd ?? bar.end);
  const normal = glyphs.name === 'ascii' ? '#' : '█';
  const diamond = glyphs.name === 'ascii' ? '*' : '◆';
  const shapes = {
    bar: normal.repeat(Math.max(1, end - start)),
    milestone: diamond,
    vert: glyphs.solid.v,
  };
  put(canvas, start, row, shapes[bar.kind], { role: 'series', series });
  const begin = scheduledTime(bar.start);
  const dates = bar.end === bar.start ? begin : begin + ' .. ' + scheduledTime(bar.end);
  const after = start + cellWidth(shapes[bar.kind]) + 1;
  if (after + cellWidth(dates) <= (ctx.config.ascii?.maxWidth ?? 80)) {
    put(canvas, after, row, dates, { role: 'label' });
    return Math.max(last, row) + 1;
  }
  const next = Math.max(last, row) + 1;
  put(canvas, 0, next, dates, { role: 'label' });
  return next + 1;
}

export function ascii(model: GanttModel, laid: GanttLayout, ctx: TextRenderContext): string {
  const canvas = new Canvas(0, 0, ctx.styleCells);
  const today = todayStyle(model, laid, ctx);
  let y = laid.title ? label(canvas, laid.title.text, 0) : 0;
  if (laid.domain) {
    const scale = scaleOf(laid, ctx.config.ascii?.maxWidth ?? 80);
    axis(canvas, laid, scale, y, ctx);
    y += 2;
    const sections = new Map(laid.sections.map((s) => [s.section, s.text]));
    const groups = new Map<number | undefined, GanttBar[]>();
    for (const bar of [...laid.bars].sort((a, b) => a.task - b.task)) {
      const index = model.tasks[bar.task]?.section;
      const group = groups.get(index) ?? [];
      group.push(bar);
      groups.set(index, group);
    }
    for (const [index, bars] of groups) {
      const title = index === undefined ? undefined : model.sections[index]?.text;
      const section = title === undefined ? undefined : sections.get(title);
      if (section) y += label(canvas, section, y);
      else if (title) put(canvas, 0, y++, title, { role: 'label' });
      for (const b of bars) y = barRow(canvas, b, scale, y, ctx, index ?? 0);
    }
    if (laid.excludes.length && laid.plot.width > 0) {
      put(canvas, 0, y, 'Excluded', { role: 'label' });
      if (scale.stacked) y++;
      const position = (px: number) =>
        Math.round(((px - laid.plot.x) / laid.plot.width) * (scale.width - 1));
      for (const r of laid.excludes) {
        const a = position(r.x);
        const b = position(r.x + r.width);
        put(canvas, scale.left + a, y, '.'.repeat(Math.max(1, b - a)), { role: 'fill' });
      }
      y++;
    }
    if (laid.today && ctx.now !== undefined) {
      put(canvas, 0, y, 'Today', { role: 'label' });
      put(
        canvas,
        scale.column(ctx.now),
        scale.stacked ? y + 1 : y,
        glyphSetOf(ctx.config).solid.v,
        today
      );
    }
  }
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
