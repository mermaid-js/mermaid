// Adapted from ZenUML Core src/utils/groupContrast.ts (a527c536).
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../THIRD_PARTY_NOTICES.
import { checkColor, checkFilter, type Attrs, type Paint } from '@mermaid-js/core/svg';
import {
  composite,
  contrastRatio,
  parseColor,
  type Rgba,
  type Theme,
} from '@mermaid-js/core/theme';
import type { GroupLayout } from '../layout/types.ts';

const MARK_THEME = {
  label: 'zenumlMessageTextColor',
  number: 'zenumlSequenceColor',
  arrow: 'zenumlMessageColor',
  lifeline: 'zenumlLifelineColor',
} as const;

export type GroupInk = (
  mark: 'label' | 'number' | 'arrow' | 'lifeline',
  start: number,
  end: number,
  badge?: boolean
) => { readonly color: 'black' | 'white'; readonly edge: boolean } | undefined;

type Ink = NonNullable<ReturnType<GroupInk>>['color'];

const BLACK = [0, 0, 0, 1] as const;
const WHITE = [255, 255, 255, 1] as const;
const SHADOWS = {
  black: checkFilter('drop-shadow(0 1px 0 black) drop-shadow(0 -1px 0 black)'),
  white: checkFilter('drop-shadow(0 1px 0 white) drop-shadow(0 -1px 0 white)'),
};

const readableInk = (background: Rgba): Ink =>
  contrastRatio(BLACK, background) >= contrastRatio(WHITE, background) ? 'black' : 'white';

export function groupTitleInk(paint: Rgba, frame: Rgba, fallback: Paint): Paint {
  return checkColor(readableInk(composite(paint, frame))) ?? fallback;
}

export const GROUP_BORDER_HALF = 0.5;
export function numberBadgeOpacity(theme: Pick<Theme, 'dark'>): number {
  return theme.dark ? 0 : 0.1;
}

interface ColorSpan {
  readonly left: number;
  readonly right: number;
  readonly background: Rgba;
}

function colorSpans(groups: readonly GroupLayout[], frame: Rgba): ColorSpan[] {
  return groups.flatMap(({ rect, color }) => {
    const fill = color === undefined ? undefined : parseColor(color);
    if (!fill?.[3]) return [];
    return [
      {
        left: rect.x - GROUP_BORDER_HALF,
        right: rect.x + rect.width + GROUP_BORDER_HALF,
        background: composite(fill, frame),
      },
    ];
  });
}

function correction(
  span: ColorSpan,
  frame: Rgba,
  foreground: Rgba,
  minimum: number,
  badge: Rgba | undefined
): Ink | undefined {
  const outside = badge ? composite(badge, frame) : frame;
  const inside = badge ? composite(badge, span.background) : span.background;
  const current = contrastRatio(composite(foreground, inside), inside);
  if (current >= minimum || current >= contrastRatio(composite(foreground, outside), outside)) {
    return;
  }
  return readableInk(inside);
}

/** The group body extends through the lifelines and message rows. */
export function groupInk(theme: Theme, groups: readonly GroupLayout[]): GroupInk | undefined {
  const frame = theme.rgba('zenumlFrameBkg');
  if (!frame || frame[3] !== 1) return;
  const spans = colorSpans(groups, frame);
  if (spans.length === 0) return;

  const number = theme.rgba(MARK_THEME.number);
  const foreground = {
    label: theme.rgba(MARK_THEME.label),
    number,
    arrow: theme.rgba(MARK_THEME.arrow),
    lifeline: theme.rgba(MARK_THEME.lifeline),
  };
  const badge: Rgba | undefined = number && [
    number[0],
    number[1],
    number[2],
    number[3] * numberBadgeOpacity(theme),
  ];
  return (mark, start, end, hasBadge) => {
    const ink = foreground[mark];
    if (!ink) return;
    const low = Math.min(start, end);
    const high = Math.max(start, end);
    for (const span of spans) {
      if (low >= span.right || high < span.left) continue;
      const color = correction(
        span,
        frame,
        ink,
        mark === 'arrow' ? 3 : 4.5,
        hasBadge ? badge : undefined
      );
      if (color) return { color, edge: low < span.left || high > span.right };
    }
  };
}

export function inkPaint(
  change: ReturnType<GroupInk>,
  fallback: Paint
): { readonly color: Paint; readonly filter?: Attrs['filter'] } {
  if (!change) return { color: fallback };
  // The writer does not accept paint-order. A checked two-sided shadow gives
  // the mark a contrasting edge without painting over its original fill.
  return change.edge
    ? { color: fallback, filter: SHADOWS[change.color] }
    : { color: checkColor(change.color) ?? fallback };
}

export function labelInk(
  ink: GroupInk | undefined,
  x: number,
  width: number,
  fallback: Paint,
  anchor: 'start' | 'middle' | 'end',
  number?: 'with-badge' | 'without-badge'
): Attrs {
  const offset = { start: 0, middle: 0.5, end: 1 }[anchor];
  const left = x - offset * width;
  const result = inkPaint(
    ink?.(number ? 'number' : 'label', left, left + width, number === 'with-badge'),
    fallback
  );
  return { fill: result.color, filter: result.filter };
}
