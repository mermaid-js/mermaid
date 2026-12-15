import type { TextRenderContext } from '@mermaid-js/core';
import { Canvas } from '@mermaid-js/core/ascii';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { droppedFeatures, glyphSetOf } from '@mermaid-js/shared/ascii';
import {
  drawMeasuredLabel,
  drawOwnedText,
  warnLostLabelStyles,
  TextColours,
  textInk,
} from '@mermaid-js/shared/ascii/labels';
import type { ActorDot, JourneyLayout, TaskLayout } from './layout/types.ts';
import type { JourneyModel } from './model.ts';

type Context = TextRenderContext & { colours: TextColours };

function fromList(
  source: readonly string[] | undefined,
  index: number | undefined
): string | undefined {
  return source?.length && index !== undefined ? source[index % source.length] : undefined;
}

function sectionInk(ctx: Context, band: number | undefined, slot: number, ast: string) {
  const configured = fromList(ctx.config.journey?.sectionColours, band);
  const fg = ctx.colours.literal(configured, ast) ?? ctx.colours.variable('textColor');
  return textInk(fg, ctx.colours.variable('fillType' + slot));
}

function actorInk(ctx: Context, dot: ActorDot) {
  // v12 has six actor<n> variables, and cycles the config list over every actor.
  const selected = dot.slot < 6 ? ctx.colours.resolved('actor' + dot.slot) : undefined;
  const author = selected === 'currentColor' ? undefined : selected;
  return textInk(
    ctx.colours.literal(author ?? fromList(ctx.config.journey?.actorColours, dot.slot), dot.ast)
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
  ctx: Context,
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
    row += drawMeasuredLabel(canvas, label, col, row, dot.slot, actorInk(ctx, dot).style) - 1;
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
  ctx: Context,
  actors: Actors
): number {
  const style = sectionInk(ctx, task.band, task.slot, task.ast).style;
  const height = task.label
    ? drawMeasuredLabel(canvas, task.label.text, 0, top, task.slot, style)
    : 1;
  const score = String(task.drawnScore);
  const symbol = marker(task, glyphSetOf(ctx.config).name === 'unicode');
  const width = ctx.config.ascii?.maxWidth ?? 80;
  const stacked = column + score.length + 2 + symbol.length > width;
  const x = stacked ? 0 : column;
  const row = stacked ? top + height : top;
  drawOwnedText(canvas, x, row, score, {
    role: 'label',
    series: task.slot,
    ...textInk(ctx.colours.variable('textColor')),
  });
  drawOwnedText(canvas, x + score.length + 2, row, symbol, {
    role: 'series',
    series: task.slot,
    ...textInk(ctx.colours.variable('faceColor')),
  });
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

function warnings(layout: JourneyLayout, ctx: Context): void {
  const dropped = droppedFeatures(
    {
      accessibility: 'accessibility metadata',
    },
    { accessibility: ['AccTitle', 'AccDescr'] }
  );
  const actors = new Map(layout.legend.map((e) => [e.actor, e.label.text]));
  warnLostLabelStyles(ctx, layout.title?.text, [
    ...[...layout.tasks, ...layout.bands].map((i) => ({ ast: i.ast, label: i.label?.text })),
    ...layout.tasks.flatMap((t) => t.dots.map((d) => ({ ast: d.ast, label: actors.get(d.actor) }))),
  ]);
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
}

function sectionHeader(
  canvas: Canvas,
  layout: JourneyLayout,
  ctx: Context,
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
      sectionInk(ctx, band, section.slot, section.ast).style
    )
  );
}

export function ascii(
  _model: JourneyModel,
  layout: JourneyLayout,
  input: TextRenderContext
): string {
  const ctx = { ...input, colours: new TextColours(input) };
  const canvas = new Canvas(0, 0, ctx.styleCells, ctx.limits.maxLayoutWork);
  let y = layout.title
    ? drawMeasuredLabel(
        canvas,
        layout.title.text,
        0,
        0,
        undefined,
        textInk(
          ctx.colours.literal(ctx.config.journey?.titleColor) ?? ctx.colours.variable('textColor')
        ).style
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
  ctx.colours.finish();
  canvas.ownership?.finish(0, 0, []);
  return canvas.toString();
}
