import type { TextRenderContext } from '@mermaid-js/core';
import { Canvas, type GlyphSet } from '@mermaid-js/core/ascii';
import { droppedFeatures, glyphSetOf, emphasised } from '@mermaid-js/shared/ascii';
import { drawMeasuredLabel, drawOwnedText } from '@mermaid-js/shared/ascii/labels';
import { groupsOf } from './layout/env.ts';
import type { TimelineBox, TimelineLayout, TimelinePeriodLayout } from './layout/types.ts';
import type { TimelineModel } from './model.ts';

import { timelineColours, type TimelineColours } from './ascii/colours.ts';

function boxLabel(
  canvas: Canvas,
  box: TimelineBox,
  x: number,
  y: number,
  colours: TimelineColours
): number {
  return drawMeasuredLabel(canvas, box.label, x, y, box.slot, colours.labels.get(box));
}

function events(
  canvas: Canvas,
  period: TimelinePeriodLayout,
  x: number,
  top: number,
  g: GlyphSet,
  colours: TimelineColours
): number {
  let y = top;
  for (const [i, event] of period.events.entries()) {
    const last = i === period.events.length - 1;
    const branch = (last ? g.solid.bl : g.tee.right) + g.solid.h + ' ';
    drawOwnedText(canvas, x, y, branch, {
      role: 'connector',
      series: period.slot,
      style: colours.branches.get(period.slot),
    });
    const height = boxLabel(canvas, event, x + 3, y, colours);
    if (!last)
      for (let j = 1; j < height; j++)
        drawOwnedText(canvas, x, y + j, g.solid.v, {
          role: 'connector',
          series: period.slot,
          style: colours.branches.get(period.slot),
        });
    y += height;
  }
  return y;
}

function lr(
  canvas: Canvas,
  periods: readonly TimelinePeriodLayout[],
  top: number,
  g: GlyphSet,
  width: number,
  colours: TimelineColours
): number {
  let y = top;
  let x = 0;
  let bottom = y;
  for (const period of periods) {
    const colWidth = period.events.reduce(
      (w, e) => Math.max(w, e.label.width + 3),
      Math.max(1, period.label.width)
    );
    if (x && x + colWidth > width) {
      x = 0;
      y = bottom + 1;
    }
    const header = boxLabel(canvas, period, x, y, colours);
    const end = events(canvas, period, x, y + header, g, colours);
    bottom = Math.max(bottom, end);
    x += colWidth + 2;
  }
  return bottom;
}

function td(
  canvas: Canvas,
  periods: readonly TimelinePeriodLayout[],
  top: number,
  g: GlyphSet,
  width: number,
  colours: TimelineColours
): number {
  let y = top;
  const name = periods.reduce((n, p) => Math.max(n, p.label.width), 0);
  const eventWidth = periods.reduce(
    (n, p) => p.events.reduce((w, e) => Math.max(w, e.label.width), n),
    0
  );
  const stacked = name + 3 + eventWidth > width;
  for (const period of periods) {
    const height = boxLabel(canvas, period, 0, y, colours);
    const end = events(
      canvas,
      period,
      stacked ? 0 : name + 1,
      stacked ? y + height : y,
      g,
      colours
    );
    y = Math.max(y + height, end);
  }
  return y;
}

function warnings(layout: TimelineLayout, ctx: TextRenderContext): void {
  const dropped = droppedFeatures(
    { accessibility: 'accessibility metadata', emphasis: 'bold and italic label text' },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  if (!ctx.styleCells)
    for (const box of [...layout.sections, ...layout.periods.flatMap((p) => [p, ...p.events])]) {
      if (emphasised(box.label)) dropped.add('emphasis', box.ast);
    }
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
}

/** Lay out each section occurrence, keeping the leading periods in their own band. */
export function ascii(
  model: TimelineModel,
  layout: TimelineLayout,
  ctx: TextRenderContext
): string {
  const canvas = new Canvas(0, 0, ctx.styleCells);
  const g = glyphSetOf(ctx.config);
  const width = ctx.config.ascii?.maxWidth ?? 80;
  const colours = timelineColours(ctx, layout);
  let y = layout.title
    ? drawMeasuredLabel(canvas, layout.title.text, 0, 0, undefined, colours.title)
    : 0;
  const draw = layout.direction === 'LR' ? lr : td;
  for (const group of groupsOf(model)) {
    const section = group.section === undefined ? undefined : layout.sections[group.section];
    if (section) {
      if (y) y++;
      y += boxLabel(canvas, section, 0, y, colours);
    }
    y = draw(
      canvas,
      group.periods.map((i) => layout.periods[i]!),
      y,
      g,
      width,
      colours
    );
  }
  warnings(layout, ctx);
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
