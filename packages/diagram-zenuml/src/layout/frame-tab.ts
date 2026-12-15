// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Geometry from ZenUML Core 5a499ceb: src/positioning/{Constants,FragmentHeaderWidth}.ts.
import { resolveEmoji } from '../emoji.ts';
import { decodeString } from '../parser/builder.ts';
export { FRAME_TAB_CUT, FRAGMENT_TAB_HEIGHT } from './metrics.ts';
import { CORE_FRAME_HEADER, FRAME_TAB_CUT, FRAGMENT_TAB_HEIGHT } from './metrics.ts';
import type { FragmentLayout, Rect } from './types.ts';
import { coreTextWidth, type ZenumlFonts, type ZenumlLayoutContext } from './measure.ts';

export function fragmentTabLabel({
  tabLabel,
  customTitle,
}: Pick<FragmentLayout, 'tabLabel' | 'customTitle'>): string {
  if (customTitle) return tabLabel;
  return tabLabel === 'tcf' ? 'Try' : tabLabel.charAt(0).toUpperCase() + tabLabel.slice(1);
}

export function fragmentNumberInset(number?: string, numberWidth = 0): number {
  return number === undefined ? 0 : numberWidth + 14;
}

export function fragmentTabRect(
  frame: Pick<FragmentLayout, 'tabLabel' | 'customTitle' | 'number' | 'numberWidth'>,
  origin: Pick<Rect, 'x' | 'y'>,
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): Rect {
  const width = coreTextWidth(fragmentTabLabel(frame), fonts.bold, ctx, 'svg');
  return {
    ...origin,
    width: 26 + fragmentNumberInset(frame.number, frame.numberWidth) + width + 4 + FRAME_TAB_CUT,
    height: FRAGMENT_TAB_HEIGHT,
  };
}

export function diagramTitleTab(title: string, fonts: ZenumlFonts, ctx: ZenumlLayoutContext): Rect {
  const width = coreTextWidth(resolveEmoji(title.replace(/\s+/gu, ' ')), fonts.title, ctx, 'svg');
  return { x: 1, y: 1, width: width + 8 + FRAME_TAB_CUT, height: CORE_FRAME_HEADER - 1 };
}

/** Section labels can be Core string literals or names; the AST keeps its source spelling. */
export function sectionTabTitle(label: string): string {
  const text = /^"(?:[^"\\]|\\.|"")*"$/u.test(label) ? decodeString(label).value : label;
  return resolveEmoji(text);
}

/** Core centers the ref body between the first lifeline and the padded right edge. */
export function refBodyOffset(leftInset: number): number {
  return (leftInset - 8) / 2;
}
