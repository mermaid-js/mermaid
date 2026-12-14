// Derived from ZenUML Core src/svg/components/group.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
import type { RenderContext } from '@mermaid-js/core';
import { checkStyle, type SvgWriter } from '@mermaid-js/core/svg';
import type { GroupLayout } from '../layout/types.ts';
import { resolveAuthorColor, type ZenumlPaints } from './paint.ts';

const groupDash = checkStyle(['stroke-dasharray:4 3']).shape['stroke-dasharray'];

export function renderCoreGroup(
  w: SvgWriter,
  g: GroupLayout,
  gp: NonNullable<ZenumlPaints['group']>,
  warn: RenderContext['warn']
): void {
  const titleBarHeight = 18;
  const sw = 1;
  const sw2 = sw / 2;
  const { x, y, width, height } = g.rect;
  const rectX = x - sw2;
  const rectY = y - sw - 1;
  const rectW = width + sw;
  const rectH = height + sw + 0.5;
  const titleY = y + titleBarHeight / 2 + 1;
  const fill = resolveAuthorColor(g.color, g.ast, gp.fill, warn);

  w.open('g', { class: 'zenuml-group participant-group', 'data-id': g.id, 'data-ast': g.ast });
  w.leaf(
    'rect',
    {
      x: rectX,
      y: rectY,
      width: rectW,
      height: rectH,
      class: 'zenuml-group-rect group-outline',
      fill,
      stroke: gp.stroke,
      'stroke-width': sw,
      'stroke-dasharray': groupDash,
    },
    'full'
  );
  if (g.label) {
    w.leaf(
      'rect',
      {
        x: x + sw2,
        y: rectY + sw2,
        width: Math.max(0, width - sw),
        height: titleBarHeight + 1 + sw2,
        class: 'group-title-bg',
        fill: fill === gp.fill ? gp.titleFill : fill,
      },
      'full'
    );
    w.open(
      'text',
      {
        x: x + width / 2,
        y: titleY,
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
        class: 'zenuml-group-label group-title-text',
        fill: gp.text,
        'font-size': 13,
        'font-weight': 'normal',
      },
      'full'
    );
    w.text(g.label);
    w.close();
  }
  w.close();
}
