// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Geometry from ZenUML Core 5a499ceb: src/positioning/{Constants,FragmentHeaderWidth}.ts.
import type { MeasuredLabel } from '@mermaid-js/core/text';
import { resolveEmoji } from '../emoji.ts';
import { decodeString } from '../parser/builder.ts';
export { FRAME_TAB_CUT, FRAGMENT_TAB_HEIGHT } from './metrics.ts';
import {
  CORE_FRAME_HEADER,
  FRAME_TAB_CUT,
  FRAGMENT_TAB_HEIGHT,
  REF_BODY_PADDING,
} from './metrics.ts';
import type { Rect } from './types.ts';
import {
  measureFragmentText,
  type MeasuredFragmentText,
  type ZenumlFonts,
  type ZenumlLayoutContext,
} from './measure.ts';

export function measureFragmentTabLabel(
  heading: { tabLabel: string; customTitle?: true },
  fonts: ZenumlFonts,
  ctx: ZenumlLayoutContext
): MeasuredFragmentText {
  const { tabLabel, customTitle } = heading;
  const label = !customTitle && tabLabel === 'tcf' ? 'try' : tabLabel;
  return measureFragmentText(label, fonts.bold, ctx, !customTitle);
}

export function fragmentNumberInset(number?: string, numberWidth = 0): number {
  return number === undefined ? 0 : numberWidth + 14;
}

export function fragmentTabRect(
  origin: Pick<Rect, 'x' | 'y'>,
  labelWidth: number,
  number?: string,
  numberWidth?: number
): Rect {
  return {
    ...origin,
    width: 26 + fragmentNumberInset(number, numberWidth) + labelWidth + 4 + FRAME_TAB_CUT,
    height: FRAGMENT_TAB_HEIGHT,
  };
}

/**
 * Computes the frame header height for a diagram title. Single-line titles at the default font
 * size stay at `CORE_FRAME_HEADER` (34 px); extra lines grow the header to hold the full label.
 */
export function diagramFrameHeader(titleBox: MeasuredLabel | undefined): number {
  if (!titleBox) return CORE_FRAME_HEADER;
  const extraLines = Math.max(0, titleBox.height - titleBox.lineHeight);
  return Math.max(CORE_FRAME_HEADER + Math.ceil(extraLines), Math.ceil(titleBox.height + 15));
}

export function diagramTitleTab(titleBox: MeasuredLabel, frameHeader: number): Rect {
  return { x: 1, y: 1, width: titleBox.width + 8 + FRAME_TAB_CUT, height: frameHeader - 1 };
}

/** Section labels can be Core string literals or names; the AST keeps its source spelling. */
export function sectionTabTitle(label: string): string {
  const text = /^"(?:[^"\\]|\\.|"")*"$/u.test(label) ? decodeString(label).value : label;
  return resolveEmoji(text);
}

/** Core centers the ref body between the first lifeline and the padded right edge. */
export function refBodyOffset(leftInset: number): number {
  return (leftInset - REF_BODY_PADDING) / 2;
}
