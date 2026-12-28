import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import type { Theme } from '@mermaid-js/core/theme';
import { TextColours } from '@mermaid-js/shared/ascii/labels';
import { scaleColors } from '../layout/env.ts';
import type { TimelineBox, TimelineLayout } from '../layout/types.ts';
import {
  authorsLine,
  paints,
  PALETTE_SLOTS,
  scaleOverrides,
  tinted,
  warnUnreadPalettes,
  type Paints,
  type ScaleOverrides,
} from '../render/paint.ts';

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

function scaleSlot(
  theme: Theme,
  overrides: ScaleOverrides,
  list: 'cScale' | 'cScaleInv' | 'cScaleLabel',
  slot: number,
  fallback: string
): string | undefined {
  return overrides.has(list, slot) ? slotName(theme, list, slot, fallback) : undefined;
}

function scaleFields(theme: Theme, overrides: ScaleOverrides, slot: number) {
  const gradient = theme.gradient() !== undefined;
  return {
    fill: gradient
      ? (scaleSlot(theme, overrides, 'cScale', slot, 'mainBkg') ?? 'mainBkg')
      : slotName(theme, 'cScale', slot, 'mainBkg'),
    text: slotName(theme, 'cScaleLabel', slot, 'nodeBorder'),
    rule: gradient
      ? (scaleSlot(theme, overrides, 'cScaleInv', slot, 'nodeBorder') ?? 'nodeBorder')
      : slotName(theme, 'cScaleInv', slot, 'nodeBorder'),
    connector: slotName(theme, 'cScaleLabel', PALETTE_SLOTS - 1, 'nodeBorder'),
  };
}

function tintedFields(
  theme: Theme,
  slot: number,
  customFill: string | undefined,
  text = 'textColor'
) {
  const n = (slot % PALETTE_SLOTS) % theme.palette('borderColorArray').length;
  return {
    fill: customFill ?? 'timelineSlotFill' + n,
    text,
    rule: customFill ?? 'timelineSlotBorder' + n,
    connector: 'lineColor',
  };
}

function fields(theme: Theme, overrides: ScaleOverrides, slot: number) {
  if (scaleColors(theme)) return scaleFields(theme, overrides, slot);
  const customFill = scaleSlot(theme, overrides, 'cScale', slot, 'mainBkg');
  const customLabel = scaleSlot(theme, overrides, 'cScaleLabel', slot, 'nodeBorder');
  if (tinted(theme)) return tintedFields(theme, slot, customFill, customLabel);
  const border = slotName(theme, 'borderColorArray', slot, 'nodeBorder');
  const solid = theme.palette('bkgColorArray').length && theme.palette('borderColorArray').length;
  return {
    fill: customFill ?? (solid ? border : 'mainBkg'),
    text: customLabel ?? 'nodeBorder',
    rule: customFill ?? border,
    connector: 'nodeBorder',
  };
}

function capture(ctx: TextRenderContext, colours: TextColours, paint: Paints) {
  const { theme } = ctx;
  const overrides = scaleOverrides(ctx);
  const authorLine = authorsLine(ctx.config) ? 'lineColor' : undefined;
  const labels = new Map<TimelineBox, Ink>();
  const branches = new Map<number, Ink>();
  const entry = (box: TimelineBox, event: boolean) => {
    const source = fields(theme, overrides, box.slot);
    const c = event ? paint.event(box.slot) : paint.box(box.slot);
    const background = colours.variable(source.fill, c.fill);
    const foreground = colours.variable(source.text, c.text);
    if (background || foreground)
      labels.set(box, { ...(background && { background }), ...(foreground && { foreground }) });
    if (!event) {
      const line =
        colours.variable(authorLine ?? source.connector, paint.line) ??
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
  const { labels, branches, entry } = capture(ctx, colours, paint);
  for (const section of layout.sections) entry(section, false);
  for (const period of layout.periods) {
    entry(period, false);
    for (const event of period.events) entry(event, true);
  }
  const title = layout.title && colours.variable('textColor', paint.title);
  colours.finish();
  return { labels, branches, title: title ? { foreground: title } : undefined };
}
