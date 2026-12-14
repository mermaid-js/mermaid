// Derived from ZenUML Core src/svg/buildStatementGeometry.ts and
// src/positioning/vertical/LayoutMetrics.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
const COMMENT_FONT_ASCENT = 15;
const COMMENT_LINE_HEIGHT = 20;

interface CommentPlacement {
  readonly anchorX: number;
  readonly top: number;
  readonly insideOccurrence: boolean;
  readonly occurrenceSide: number;
  readonly startsWithCode: boolean;
  readonly lineCount: number;
}

export function coreCommentPosition(input: CommentPlacement): {
  readonly x: number;
  readonly baseline: number;
  readonly height: number;
  readonly lineHeight: number;
} {
  const commentXOffset = input.insideOccurrence ? input.occurrenceSide + 1 : 1;
  const codeSpanPadding = input.startsWithCode ? 2 : 0;
  return {
    x: input.anchorX + commentXOffset + codeSpanPadding,
    baseline: input.top + COMMENT_FONT_ASCENT,
    height: input.lineCount * COMMENT_LINE_HEIGHT,
    lineHeight: COMMENT_LINE_HEIGHT,
  };
}
