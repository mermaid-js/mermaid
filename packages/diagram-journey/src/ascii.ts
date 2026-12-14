import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { Canvas } from '@mermaid-js/core/ascii';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { parseColor } from '@mermaid-js/core/theme';
import { droppedFeatures, glyphSetOf } from '@mermaid-js/shared/ascii';
import {
  drawMeasuredLabel,
  drawOwnedText,
  warnLostLabelStyles,
} from '@mermaid-js/shared/ascii/labels';
import type { ActorDot, JourneyLayout, TaskLayout } from './layout/types.ts';
import type { JourneyModel } from './model.ts';

type Ink = StyledTextRun['style'];

/** Only author colours which can be represented as literal terminal colours. */
function ink(value: unknown): Ink {
  return typeof value === 'string' && parseColor(value) ? { foreground: value } : undefined;
}

function fromList(source: readonly string[] | undefined, index: number | undefined): Ink {
  return source?.length && index !== undefined ? ink(source[index % source.length]) : undefined;
}

function actorInk(ctx: TextRenderContext, dot: ActorDot): Ink {
  const name = 'actor' + dot.slot;
  const vars = ctx.config.themeVariables as Readonly<Record<string, unknown>> | undefined;
  return (
    (dot.slot < 6 ? ink(vars?.[name]) : undefined) ??
    fromList(ctx.config.journey?.actorColours, dot.slot)
  );
}

function marker(task: TaskLayout, unicode: boolean): string {
  const count = Math.ceil(task.drawnScore);
  if (!count) return unicode ? '○' : 'o';
  return (unicode ? '●' : '*').repeat(count);
}

type Actors = ReadonlyMap<string, MeasuredLabel>;

function actorNames(
  canvas: Canvas,
  task: TaskLayout,
  at: { x: number; y: number },
  ctx: TextRenderContext,
  actors: Actors,
  belowLabel: number
): number {
  const width = ctx.config.ascii?.maxWidth ?? 80;
  let col = at.x;
  let row = at.y;
  for (const [i, dot] of task.dots.entries()) {
    const label = actors.get(dot.actor)!;
    const size = label.width;
    if (col && col + size > width) {
      col = size + 2 <= width ? 2 : 0;
      row = Math.max(row + 1, belowLabel);
    }
    row += drawMeasuredLabel(canvas, label, col, row, dot.slot, actorInk(ctx, dot)) - 1;
    col += label.widths.at(-1) ?? 0;
    if (i < task.dots.length - 1) {
      drawOwnedText(canvas, col, row, ',', { role: 'label' });
      col += 2;
    }
  }
  return row + 1;
}

function taskRow(
  canvas: Canvas,
  task: TaskLayout,
  top: number,
  column: number,
  ctx: TextRenderContext,
  actors: Actors
): number {
  const style = fromList(ctx.config.journey?.sectionColours, task.band);
  const height = task.label
    ? drawMeasuredLabel(canvas, task.label.text, 0, top, task.slot, style)
    : 1;
  const score = String(task.drawnScore);
  const symbol = marker(task, glyphSetOf(ctx.config).name === 'unicode');
  const width = ctx.config.ascii?.maxWidth ?? 80;
  const stacked = column + score.length + 2 + symbol.length > width;
  const x = stacked ? 0 : column;
  const row = stacked ? top + height : top;
  drawOwnedText(canvas, x, row, score, { role: 'label', series: task.slot });
  drawOwnedText(canvas, x + score.length + 2, row, symbol, { role: 'series', series: task.slot });
  const end = actorNames(
    canvas,
    task,
    { x: x + score.length + symbol.length + 4, y: row },
    ctx,
    actors,
    top + height
  );
  return Math.max(top + height, end);
}

function warnings(layout: JourneyLayout, ctx: TextRenderContext): void {
  const dropped = droppedFeatures(
    {
      accessibility: 'accessibility metadata',
      style: 'journey colours',
    },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  const actors = new Map(layout.legend.map((e) => [e.actor, e.label.text]));
  warnLostLabelStyles(ctx, layout.title?.text, [
    ...[...layout.tasks, ...layout.bands].map((i) => ({ ast: i.ast, label: i.label?.text })),
    ...layout.tasks.flatMap((t) => t.dots.map((d) => ({ ast: d.ast, label: actors.get(d.actor) }))),
  ]);
  if (!ctx.styleCells) {
    const cfg = ctx.config.journey;
    for (const item of [...layout.tasks, ...layout.bands]) {
      if (cfg?.sectionColours?.length) dropped.add('style', item.ast);
    }
    if (cfg?.actorColours?.length || cfg?.titleColor) dropped.add('style');
  }
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
}

function sectionHeader(
  canvas: Canvas,
  layout: JourneyLayout,
  ctx: TextRenderContext,
  band: number | undefined,
  top: number
): number {
  const section = band === undefined ? undefined : layout.bands[band];
  if (!section?.label) return top;
  const y = top ? top + 1 : top;
  return (
    y +
    drawMeasuredLabel(
      canvas,
      section.label.text,
      0,
      y,
      section.slot,
      fromList(ctx.config.journey?.sectionColours, band)
    )
  );
}

export function ascii(_model: JourneyModel, layout: JourneyLayout, ctx: TextRenderContext): string {
  const canvas = new Canvas(0, 0, ctx.styleCells);
  let y = layout.title
    ? drawMeasuredLabel(
        canvas,
        layout.title.text,
        0,
        0,
        undefined,
        ink(ctx.config.journey?.titleColor)
      )
    : 0;
  const actors = new Map(layout.legend.map((entry) => [entry.actor, entry.label.text]));
  let band: number | undefined;
  const column = layout.tasks.reduce((n, t) => Math.max(n, t.label?.text.width ?? 0), 0) + 2;
  for (const task of layout.tasks) {
    if (task.band !== band) {
      band = task.band;
      y = sectionHeader(canvas, layout, ctx, band, y);
    }
    y = taskRow(canvas, task, y, column, ctx, actors);
  }
  warnings(layout, ctx);
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
