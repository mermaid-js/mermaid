// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// From ZenUML Core 5a499ceb: src/svg/components/frameTab.ts.
import type { Attrs, SvgWriter } from '@mermaid-js/core/svg';
import { FRAME_TAB_CUT } from '../layout/frame-tab.ts';
import type { Rect } from '../layout/types.ts';

export function drawFrameTab(
  w: SvgWriter,
  { x, y, width, height }: Rect,
  fill: Pick<Attrs, 'class' | 'fill' | 'fill-opacity'>,
  rule: Pick<Attrs, 'class' | 'stroke'>,
  radius: number
): void {
  const right = x + width;
  const bottom = y + height;
  const cut = FRAME_TAB_CUT;
  const shape = w.path().moveTo(x, y + radius);
  if (radius) shape.quadTo(x, y, x + radius, y);
  shape
    .lineTo(right, y)
    .lineTo(right, bottom - cut)
    .lineTo(right - cut, bottom)
    .lineTo(x, bottom)
    .close();
  w.leaf('path', { ...fill, d: shape.done() });

  // The outer frame already supplies the top and left edges.
  const rightRule = right - 0.5;
  const bottomRule = bottom - 0.5;
  const edge = w
    .path()
    .moveTo(rightRule, y)
    .lineTo(rightRule, bottomRule - cut)
    .lineTo(rightRule - cut, bottomRule)
    .lineTo(x, bottomRule);
  w.leaf('path', { ...rule, d: edge.done(), fill: 'none', 'stroke-width': 1 });
}
