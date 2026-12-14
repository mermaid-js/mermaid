import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { checkedPalette, parseColor, type Theme } from '@mermaid-js/core/theme';
import { asciiDropped } from '@mermaid-js/shared/ascii';
import { authoredColours } from '@mermaid-js/shared/config/authored';
import { scaleColors } from '../layout/env.ts';
import type { TimelineBox, TimelineLayout } from '../layout/types.ts';
import { paints, PALETTE_SLOTS, tinted, warnUnreadPalettes, type Paints } from '../render/paint.ts';

type Ink = NonNullable<StyledTextRun['style']>;

export interface TimelineColours {
  readonly labels: ReadonlyMap<TimelineBox, Ink>;
  readonly branches: ReadonlyMap<number, Ink>;
  readonly title?: Ink | undefined;
}

function authorNames(ctx: TextRenderContext): Set<string> {
  const names = new Set(authoredColours(ctx.config));
  const vars = ctx.config.themeVariables as Record<string, unknown> | undefined;
  for (const key of ['cScale', 'cScaleInv', 'cScaleLabel', 'borderColorArray', 'bkgColorArray']) {
    const palette = checkedPalette(vars?.[key]);
    if (palette?.length) {
      names.add(key);
      palette.forEach((_, i) => names.add(key + i));
    }
  }
  return names;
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
      text: 'textColor',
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

function colour(
  theme: Theme,
  names: ReadonlySet<string>,
  name: string,
  paint: unknown
): string | undefined {
  if (!names.has(name)) return undefined;
  if (typeof paint === 'string' && parseColor(paint)) return paint;
  const literal = theme.value(name);
  return parseColor(literal) ? literal : undefined;
}

function capture(theme: Theme, names: Set<string>, paint: Paints) {
  const labels = new Map<TimelineBox, Ink>();
  const branches = new Map<number, Ink>();
  const entry = (box: TimelineBox, event: boolean) => {
    const source = fields(theme, box.slot);
    const c = event ? paint.event(box.slot) : paint.box(box.slot);
    const background = colour(theme, names, source.fill, c.fill);
    const foreground = colour(theme, names, source.text, c.text);
    if (background || foreground)
      labels.set(box, { ...(background && { background }), ...(foreground && { foreground }) });
    if (!event) {
      const line =
        colour(theme, names, source.connector, paint.line) ??
        colour(theme, names, source.rule, c.rule?.stroke ?? c.stroke);
      if (line) branches.set(box.slot, { foreground: line });
    }
  };
  return { labels, branches, entry };
}

export function timelineColours(ctx: TextRenderContext, layout: TimelineLayout): TimelineColours {
  const names = authorNames(ctx);
  if (!names.size) return { labels: new Map(), branches: new Map() };
  warnUnreadPalettes(ctx);
  const paint = paints(
    ctx,
    Boolean(layout.title),
    layout.periods.map((p) => p.slot)
  );
  const { labels, branches, entry } = capture(ctx.theme, names, paint);
  for (const section of layout.sections) entry(section, false);
  for (const period of layout.periods) {
    entry(period, false);
    for (const event of period.events) entry(event, true);
  }
  const title = layout.title && colour(ctx.theme, names, 'textColor', paint.title);
  if (!ctx.styleCells && (labels.size || branches.size || title))
    ctx.warn(asciiDropped('style', [], 'timeline colours'));
  return { labels, branches, title: title ? { foreground: title } : undefined };
}
