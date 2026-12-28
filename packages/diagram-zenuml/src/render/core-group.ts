// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
// Derived from ZenUML Core src/svg/components/group.ts.
import type { RenderContext } from '@mermaid-js/core';
import { checkStyle, type SvgWriter } from '@mermaid-js/core/svg';
import { parseColor, type Rgba } from '@mermaid-js/core/theme';
import { resolveEmoji } from '../emoji.ts';
import type { GroupLayout } from '../layout/types.ts';
import { resolveAuthorColor, type ZenumlPaints } from './paint.ts';
import { GROUP_BORDER_HALF, GROUP_TITLE_FONT_SIZE } from '../layout/metrics.ts';
import { groupTitleInk } from './group-ink.ts';

export function renderCoreGroup(
  w: SvgWriter,
  g: GroupLayout,
  gp: NonNullable<ZenumlPaints['group']>,
  warn: RenderContext['warn'],
  frame: Rgba | undefined
): void {
  const titleBarHeight = 18;
  const sw = 1;
  const sw2 = GROUP_BORDER_HALF;
  const { x, y, width, height } = g.rect;
  const rectX = x - sw2;
  const rectY = y - sw - 1;
  const rectW = width + sw;
  const rectH = height + sw + 0.5;
  const titleY = y + titleBarHeight / 2 + 1;
  const fill = resolveAuthorColor(g.color, g.ast, gp.fill, warn);
  const colored = fill !== gp.fill;
  const rgb = colored ? parseColor(fill) : undefined;
  const titleInk = rgb && frame?.[3] === 1 ? groupTitleInk(rgb, frame, gp.text) : gp.text;

  w.open('g', { class: 'zenuml-group participant-group', 'data-id': g.id, 'data-ast': g.ast });
  w.leaf('rect', {
    x: rectX,
    y: rectY,
    width: rectW,
    height: rectH,
    class: 'zenuml-group-rect group-outline',
    fill,
    stroke: gp.stroke,
    'stroke-width': sw,
    'stroke-dasharray': checkStyle(['stroke-dasharray:4 3']).shape['stroke-dasharray'],
  });
  if (g.label && !colored) {
    w.leaf('rect', {
      x: x + sw2,
      y: rectY + sw2,
      width: Math.max(0, width - sw),
      height: titleBarHeight + 1 + sw2,
      class: 'group-title-bg',
      fill: gp.titleFill,
    });
  }
  if (g.label) {
    w.open('text', {
      x: x + width / 2,
      y: titleY,
      'text-anchor': 'middle',
      'dominant-baseline': 'middle',
      class: 'zenuml-group-label group-title-text',
      fill: titleInk,
      'font-size': GROUP_TITLE_FONT_SIZE,
      'font-weight': 'normal',
    });
    w.text(resolveEmoji(g.label));
    w.close();
  }
  w.close();
}
