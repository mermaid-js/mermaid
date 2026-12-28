// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Derived from ZenUML Core src/svg/buildParticipantGeometry.ts.
import type { ParticipantLayout, Rect } from './types.ts';

/**
 * Core's group reaches two pixels outside the members and starts above their
 * headers. Native participant rectangles already carry the frame offset.
 */
export function coreGroupGeometry(
  members: readonly ParticipantLayout[],
  diagramBottom: number,
  titleWidth: number
): Rect {
  let minLeft = Infinity;
  let maxRight = -Infinity;
  let minY = Infinity;
  for (const member of members) {
    minLeft = Math.min(minLeft, member.x);
    maxRight = Math.max(maxRight, member.x + member.width);
    minY = Math.min(minY, member.topY);
  }
  const outlineMargin = -2;
  const width = Math.max(maxRight - minLeft - 2 * outlineMargin, titleWidth);
  const x = (minLeft + maxRight - width) / 2;
  const y = minY - 20 + 1.5;
  const height = Math.max(0, diagramBottom - y);
  return { x, y, width, height };
}
