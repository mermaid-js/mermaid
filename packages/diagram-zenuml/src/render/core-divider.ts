// Derived from ZenUML Core src/svg/components/divider.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
import type { SvgWriter } from '@mermaid-js/core/svg';
import type { DividerLayout } from '../layout/types.ts';
import type { ZenumlPaints } from './paint.ts';

const PAD_X = 8;
const BOX_HEIGHT = 28;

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
  const centerX = (d.x1 + d.x2) / 2;
  const borderWidth = 1;
  const totalWidth = d.labelBox.width + PAD_X * 2 + borderWidth * 2;
  const innerWidth = totalWidth - borderWidth;
  const innerHeight = BOX_HEIGHT - borderWidth;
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
  w.leaf('line', { ...line, x1: d.x1, x2: outerLeft }, 'full');
  w.leaf('line', { ...line, x1: outerRight, x2: d.x2 }, 'full');
  w.leaf(
    'rect',
    {
      x: boxX,
      y: boxY,
      width: innerWidth,
      height: innerHeight,
      rx: 2,
      class: 'zenuml-divider-box divider-bg',
      fill: paint.fill,
      stroke: paint.border,
    },
    'full'
  );
  w.open(
    'text',
    {
      x: centerX,
      y: d.y,
      'text-anchor': 'middle',
      'dominant-baseline': 'central',
      class: 'zenuml-divider-label divider-label',
      fill: paint.text,
    },
    'full'
  );
  w.text(label);
  w.close();
  w.close();
}
