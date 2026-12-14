import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { parseColor } from '@mermaid-js/core/theme';
import { asciiDropped } from '@mermaid-js/shared/ascii';
import { authoredColours } from '@mermaid-js/shared/config/authored';
import { scaleColors } from '../layout/env.ts';
import type { TimelineBox, TimelineLayout } from '../layout/types.ts';
import { paints, PALETTE_SLOTS, warnUnreadPalettes } from '../render/paint.ts';

export type Ink = NonNullable<StyledTextRun['style']>;

export interface TimelineColours {
  readonly labels: ReadonlyMap<TimelineBox, Ink>;
  readonly branches: ReadonlyMap<number, Ink>;
  readonly title?: Ink | undefined;
}

export function timelineColours(ctx: TextRenderContext, layout: TimelineLayout): TimelineColours {
  const labels = new Map<TimelineBox, Ink>();
  const branches = new Map<number, Ink>();
  const names = authoredColours(ctx.config);
  if (!names.size) return { labels, branches };
  warnUnreadPalettes(ctx);
  if (!ctx.styleCells) {
    if (
      [...names].some((name) =>
        /^(?:cScale(?:Inv|Label)?\d+|mainBkg|nodeBorder|textColor)$/.test(name)
      )
    ) {
      ctx.warn(asciiDropped('style', [], 'timeline colours'));
    }
    return { labels, branches };
  }
  const paint = paints(
    ctx,
    Boolean(layout.title),
    layout.periods.map((p) => p.slot)
  );
  const scales = scaleColors(ctx.theme);
  const literal = (read: unknown, fallback?: string) => {
    if (typeof read === 'string' && parseColor(read)) return read;
    return fallback && parseColor(fallback) ? fallback : undefined;
  };
  const entry = (box: TimelineBox, event: boolean) => {
    const slot = box.slot % PALETTE_SLOTS;
    const c = event ? paint.event(box.slot) : paint.box(box.slot);
    const fill = scales ? 'cScale' + slot : 'mainBkg';
    const ink = scales ? 'cScaleLabel' + slot : 'nodeBorder';
    const rule = scales ? 'cScaleInv' + slot : 'nodeBorder';
    const background = names.has(fill) ? literal(c.fill, ctx.theme.value(fill)) : undefined;
    const foreground = names.has(ink) ? literal(c.text, ctx.theme.value(ink)) : undefined;
    if (background || foreground)
      labels.set(box, { ...(background && { background }), ...(foreground && { foreground }) });
    if (names.has(rule) && !event) {
      const color = literal(c.rule?.stroke ?? c.stroke, ctx.theme.value(rule));
      if (color) branches.set(box.slot, { foreground: color });
    }
  };
  for (const section of layout.sections) entry(section, false);
  for (const period of layout.periods) {
    entry(period, false);
    for (const event of period.events) entry(event, true);
  }
  const title = names.has('textColor')
    ? literal(paint.title, ctx.theme.value('textColor'))
    : undefined;
  return { labels, branches, title: title ? { foreground: title } : undefined };
}
