import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import type { Theme } from '@mermaid-js/core/theme';
import { TextColours } from '@mermaid-js/shared/ascii/labels';
import { scaleColors } from '../layout/env.ts';
import type { TimelineBox, TimelineLayout } from '../layout/types.ts';
import { paints, PALETTE_SLOTS, tinted, warnUnreadPalettes, type Paints } from '../render/paint.ts';

export type Ink = NonNullable<StyledTextRun['style']>;

export interface TimelineColours {
  readonly labels: ReadonlyMap<TimelineBox, Ink>;
  readonly branches: ReadonlyMap<number, Ink>;
  readonly title?: Ink | undefined;
}

/** Palette slots wrap at twelve classes first, then at the active list's own length (D258). */
function slotName(theme: Theme, list: string, slot: number, fallback: string): string {
  const n = theme.palette(list).length;
  return n ? list + ((slot % PALETTE_SLOTS) % n) : fallback;
}

function fields(theme: Theme, slot: number) {
  if (scaleColors(theme)) {
    const gradient = theme.gradient() !== undefined;
    return {
      fill: gradient ? 'mainBkg' : slotName(theme, 'cScale', slot, 'mainBkg'),
      text: slotName(theme, 'cScaleLabel', slot, 'nodeBorder'),
      rule: gradient ? 'nodeBorder' : slotName(theme, 'cScaleInv', slot, 'nodeBorder'),
      connector: slotName(theme, 'cScaleLabel', PALETTE_SLOTS - 1, 'nodeBorder'),
    };
  }
  const border = slotName(theme, 'borderColorArray', slot, 'nodeBorder');
  if (tinted(theme)) {
    const n = (slot % PALETTE_SLOTS) % theme.palette('borderColorArray').length;
    return {
      fill: 'timelineSlotFill' + n,
      text: 'timelineSlotLabel' + n,
      rule: 'timelineSlotBorder' + n,
      connector: 'lineColor',
    };
  }
  const solid = theme.palette('bkgColorArray').length && theme.palette('borderColorArray').length;
  return {
    fill: solid ? border : 'mainBkg',
    text: 'nodeBorder',
    rule: border,
    connector: 'nodeBorder',
  };
}

function capture(theme: Theme, colours: TextColours, paint: Paints) {
  const labels = new Map<TimelineBox, Ink>();
  const branches = new Map<number, Ink>();
  const entry = (box: TimelineBox, event: boolean) => {
    const source = fields(theme, box.slot);
    const c = event ? paint.event(box.slot) : paint.box(box.slot);
    const background = colours.variable(source.fill, c.fill);
    const foreground = colours.variable(source.text, c.text);
    if (background || foreground)
      labels.set(box, { ...(background && { background }), ...(foreground && { foreground }) });
    if (!event) {
      const line =
        colours.variable(source.connector, paint.line) ??
        colours.variable(source.rule, c.rule?.stroke ?? c.stroke);
      if (line) branches.set(box.slot, { foreground: line });
    }
  };
  return { labels, branches, entry };
}

export function timelineColours(ctx: TextRenderContext, layout: TimelineLayout): TimelineColours {
  if (!ctx.config.themeVariables) return { labels: new Map(), branches: new Map() };
  const colours = new TextColours(ctx);
  warnUnreadPalettes(ctx);
  const paint = paints(
    ctx,
    Boolean(layout.title),
    layout.periods.map((p) => p.slot)
  );
  const { labels, branches, entry } = capture(ctx.theme, colours, paint);
  for (const section of layout.sections) entry(section, false);
  for (const period of layout.periods) {
    entry(period, false);
    for (const event of period.events) entry(event, true);
  }
  const title = layout.title && colours.variable('textColor', paint.title);
  colours.finish();
  return { labels, branches, title: title ? { foreground: title } : undefined };
}
