// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Derived from ZenUML Core src/svg/components/divider.ts.
import { DIVIDER_PADDING_X, DIVIDER_BOX_HEIGHT } from '../layout/metrics.ts';
import type { SvgWriter } from '@mermaid-js/core/svg';
import type { DividerLayout } from '../layout/types.ts';
import type { ZenumlPaints } from './paint.ts';

/** Strip delimiter runs only at the original endpoints, then trim the remaining label. */
function dividerText(label: string): string {
  let start = 0;
  let end = label.length;
  while (label[start] === '=') start++;
  while (end > start && label[end - 1] === '=') end--;
  return label.slice(start, end).trim();
}

export function renderCoreDivider(
  w: SvgWriter,
  d: DividerLayout,
  paint: ZenumlPaints['divider']
): void {
  const label = dividerText(d.label);
  const centerX = d.labelRect.x + d.labelRect.width / 2;
  const borderWidth = 1;
  const totalWidth = d.labelBox.width + DIVIDER_PADDING_X * 2 + borderWidth * 2;
  const innerWidth = totalWidth - borderWidth;
  const innerHeight = DIVIDER_BOX_HEIGHT - borderWidth;
  const boxX = centerX - innerWidth / 2;
  const boxY = d.y - innerHeight / 2;
  const outerLeft = boxX - borderWidth / 2;
  const outerRight = boxX + innerWidth + borderWidth / 2;

  w.open('g', { class: 'zenuml-divider divider', 'data-id': d.ast, 'data-ast': d.ast });
  const line = {
    class: 'zenuml-divider-line divider-line',
    y1: d.y,
    y2: d.y,
    stroke: paint.border,
  };
  w.leaf('line', { ...line, x1: d.x1, x2: Math.max(d.x1, outerLeft) });
  w.leaf('line', { ...line, x1: Math.min(d.x2, outerRight), x2: d.x2 });
  w.leaf('rect', {
    x: boxX,
    y: boxY,
    width: innerWidth,
    height: innerHeight,
    rx: 2,
    class: 'zenuml-divider-box divider-bg',
    fill: paint.fill,
    stroke: paint.border,
  });
  w.open('text', {
    x: centerX,
    y: d.y,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
    class: 'zenuml-divider-label divider-label',
    fill: paint.text,
  });
  w.text(label);
  w.close();
  w.close();
}
