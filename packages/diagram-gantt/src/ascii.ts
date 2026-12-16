import type { TextRenderContext, StyledTextRun } from '@mermaid-js/core';
import { Canvas, cellWidth } from '@mermaid-js/core/ascii';
import { checkStyle } from '@mermaid-js/core/svg';
import { parseColor } from '@mermaid-js/core/theme';
import {
  drawMeasuredLabel,
  drawOwnedText as put,
  warnLostLabelStyles,
  TextColours,
  textInk,
} from '@mermaid-js/shared/ascii/labels';
import { droppedFeatures, glyphSetOf } from '@mermaid-js/shared/ascii';
import { timeFormat } from './dates/index.ts';
import type { GanttBar, GanttLayout } from './layout/types.ts';
import type { GanttModel } from './model.ts';

import { bandColour, sectionColour, barColours, labelColour } from './render/paint.ts';

type Context = TextRenderContext & { colours: TextColours };
type Owner = Omit<StyledTextRun, 'text'>;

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

function todayId(ctx: Context): string | undefined {
  let id: string | undefined;
  for (const n of ctx.ast?.children ?? []) {
    if (n.type === 'Setting' && 'setting' in n && n.setting === 'todayMarker') id = n.id;
  }
  return id;
}

function todayStyle(model: GanttModel, laid: GanttLayout, ctx: Context): Owner {
  const drops = droppedFeatures(
    {
      link: 'links and callbacks',
      accessibility: 'accessibility metadata',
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
      ctx.colours.lose(todayId(ctx));
    }
  }
  for (const click of model.clicks) drops.add('link', click.ast);
  for (const w of drops.warnings(ctx.ast)) ctx.warn(w);
  return {
    role: 'axis',
    ...textInk(foreground ?? (laid.today && ctx.colours.variable('todayLineColor'))),
  };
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

function axis(canvas: Canvas, laid: GanttLayout, scale: Scale, y: number, ctx: Context): void {
  const glyphs = glyphSetOf(ctx.config);
  const owner = { role: 'axis', ...textInk(ctx.colours.variable('gridColor')) } as const;
  const tickLabel = { role: 'axis', ...textInk(ctx.colours.variable('textColor')) } as const;
  put(canvas, scale.left, y + 1, glyphs.solid.h.repeat(scale.width), owner);
  const ticks = laid.bottomAxis.ticks;
  const fallback = () =>
    [...new Set([laid.domain!.start, laid.domain!.end])].map((time) => ({
      time,
      label: timeFormat('%Y-%m-%d', new Date(time)),
    }));
  for (const tick of axisLabels(ticks.length ? ticks : fallback(), scale)) {
    const x = scale.column(tick.time);
    put(canvas, x, y, tick.label, tickLabel);
    put(canvas, x, y + 1, glyphs.tee.up, owner);
  }
}

/**
 * The ticks the text axis labels. A tick on the same date as the labelled tick before
 * it, with the same label (a 12:00 tick under a date-only format), marks no new date,
 * so a label stays at the first tick that has it. A repeated label on another date
 * (monthly ticks under `%d`) is kept. When every label does not fit, every second,
 * third, ... one is kept, so the labels stay evenly spaced. A label's own leading
 * blank may serve as the gap before it.
 */
function axisLabels<T extends { time: number; label: string }>(
  ticks: readonly T[],
  scale: Scale
): T[] {
  const labelled: T[] = [];
  for (const tick of ticks) {
    const last = labelled.at(-1);
    if (last?.label === tick.label && localDate(last.time) === localDate(tick.time)) continue;
    labelled.push(tick);
  }
  const every = (stride: number) => labelled.filter((_, i) => i % stride === 0);
  const fits = (stride: number) => {
    let next = scale.left;
    for (let i = 0; i < labelled.length; i += stride) {
      const { time, label } = labelled[i]!;
      const x = scale.column(time);
      if (x + (label.startsWith(' ') ? 1 : 0) < next) return false;
      next = x + cellWidth(label) + 1;
    }
    return true;
  };
  for (let stride = 1; stride < labelled.length; stride++) {
    if (fits(stride)) return every(stride);
  }
  return labelled.slice(0, 1);
}

/** The host-local midnight of a time, which identifies its calendar date (D270). */
function localDate(time: number): number {
  return new Date(time).setHours(0, 0, 0, 0);
}

/** Local schedule times, including sub-day precision only where it was used. */
function scheduledTime(time: number): string {
  const d = new Date(time);
  if (d.getMilliseconds()) return timeFormat('%Y-%m-%d %H:%M:%S.%L', d);
  if (d.getSeconds()) return timeFormat('%Y-%m-%d %H:%M:%S', d);
  if (d.getMinutes() || d.getHours()) return timeFormat('%Y-%m-%d %H:%M', d);
  return timeFormat('%Y-%m-%d', d);
}

/** Task status supplies the visual font independently of inline formatting in the measured label. */
function taskLabelStyle(bar: GanttBar, paint: StyledTextRun['style']): StyledTextRun['style'] {
  if (!bar.clickable && !bar.milestone) return paint;
  return { ...paint, ...(bar.clickable && { bold: true }), ...(bar.milestone && { italic: true }) };
}

function barRow(canvas: Canvas, bar: GanttBar, scale: Scale, y: number, ctx: Context): number {
  const label = textInk(
    ctx.colours.variable(labelColour(bar)),
    ctx.colours.variable(bandColour(bar.slot))
  );
  const count = drawMeasuredLabel(
    canvas,
    bar.label.text,
    0,
    y,
    bar.slot,
    taskLabelStyle(bar, label.style)
  );
  const statusText = status(bar);
  const last = y + count - 1;
  if (statusText)
    put(canvas, bar.label.text.widths[count - 1] ?? 0, last, statusText, {
      role: 'label',
      ...label,
    });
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
  const source = barColours(bar);
  const fill = ctx.colours.variable(source.fill);
  const stroke = ctx.colours.variable(source.stroke);
  const ink =
    bar.kind === 'vert' ? textInk(stroke ?? fill) : textInk(fill ?? stroke, fill && stroke);
  put(canvas, start, row, shapes[bar.kind], { role: 'series', series: bar.slot, ...ink });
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

function drawSections(
  canvas: Canvas,
  model: GanttModel,
  laid: GanttLayout,
  ctx: Context,
  scale: Scale,
  top: number
): number {
  let y = top;
  const sections = new Map(laid.sections.map((s) => [s.section, s]));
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
    if (section) {
      const ink = textInk(
        ctx.colours.variable(sectionColour(section.slot)),
        ctx.colours.variable(bandColour(section.slot))
      );
      y += drawMeasuredLabel(canvas, section.text, 0, y, section.slot, ink.style);
    }
    for (const b of bars) y = barRow(canvas, b, scale, y, ctx);
  }
  return y;
}

function drawExclusions(
  canvas: Canvas,
  laid: GanttLayout,
  scale: Scale,
  top: number,
  colours: TextColours
): number {
  let y = top;
  if (laid.excludes.length && laid.plot.width > 0) {
    put(canvas, 0, y, 'Excluded', { role: 'label' });
    if (scale.stacked) y++;
    const position = (px: number) =>
      Math.round(((px - laid.plot.x) / laid.plot.width) * (scale.width - 1));
    for (const r of laid.excludes) {
      const a = position(r.x);
      const b = position(r.x + r.width);
      put(canvas, scale.left + a, y, '.'.repeat(Math.max(1, b - a)), {
        role: 'fill',
        ...textInk(colours.variable('excludeBkgColor')),
      });
    }
    y++;
  }
  return y;
}

export function ascii(model: GanttModel, laid: GanttLayout, input: TextRenderContext): string {
  const ctx = { ...input, colours: new TextColours(input) };
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  warnLostLabelStyles(ctx, laid.title?.text, [
    ...laid.sections.map((s) => ({ ast: s.ast, label: s.text })),
    ...laid.bars.map((b) => ({ ast: b.ast, label: b.label.text })),
  ]);
  const today = todayStyle(model, laid, ctx);
  let y = laid.title
    ? drawMeasuredLabel(
        canvas,
        laid.title.text,
        0,
        0,
        undefined,
        textInk(ctx.colours.variable('titleColor')).style
      )
    : 0;
  if (laid.domain) {
    const scale = scaleOf(laid, ctx.config.ascii?.maxWidth ?? 80);
    axis(canvas, laid, scale, y, ctx);
    y += 2;
    y = drawSections(canvas, model, laid, ctx, scale, y);
    y = drawExclusions(canvas, laid, scale, y, ctx.colours);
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
  ctx.colours.finish();
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
