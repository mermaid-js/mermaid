// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Derived from ZenUML Core src/svg/buildStatementGeometry.ts and
// src/positioning/vertical/LayoutMetrics.ts.
import { COMMENT_FONT_ASCENT, COMMENT_LINE_HEIGHT } from './metrics.ts';

export function coreCommentPosition(input: {
  readonly anchorX: number;
  readonly top: number;
  readonly insideOccurrence: boolean;
  readonly occurrenceSide: number;

  readonly lineCount: number;
}): {
  readonly x: number;
  readonly baseline: number;
  readonly height: number;
  readonly lineHeight: number;
} {
  const commentXOffset = input.insideOccurrence ? input.occurrenceSide + 1 : 1;

  return {
    x: input.anchorX + commentXOffset,
    baseline: input.top + COMMENT_FONT_ASCENT,
    height: input.lineCount * COMMENT_LINE_HEIGHT,
    lineHeight: COMMENT_LINE_HEIGHT,
  };
}
