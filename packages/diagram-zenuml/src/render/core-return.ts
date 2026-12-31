// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
import { drawCoreText } from './core-text.ts';
// Derived from ZenUML Core src/svg/components/return.ts.
import type { SvgWriter } from '@mermaid-js/core/svg';
import { drawReturnIcon } from './icons/return.ts';
import { resolveEmoji } from '../emoji.ts';
import type { MessageLayout } from '../layout/types.ts';
import type { ZenumlPaints } from './paint.ts';
import { inkPaint, labelInk, type GroupInk } from './group-ink.ts';

/** A self return has an icon and label and does not draw a second call loop. */
export function renderCoreSelfReturn(
  w: SvgWriter,
  r: MessageLayout,
  paint: ZenumlPaints,
  ink?: GroupInk
): void {
  const iconSize = 12;
  const iconMargin = 4;
  const iconX = r.fromX + iconMargin;
  const iconY = r.y - 12;
  const labelX = iconX + iconSize + iconMargin;
  const labelY = r.y - 1;
  const icon = inkPaint(ink?.('label', iconX, iconX + iconSize), paint.message.text);
  drawReturnIcon(w, iconX, iconY, iconSize, icon.color, icon.filter);
  drawCoreText(
    w,
    {
      x: labelX,
      y: labelY,
      'text-anchor': 'start',
      class: 'zenuml-message-label return-label',
      ...labelInk(ink, labelX, r.labelBox.width, paint.message.text, 'start'),
      'font-size': paint.message.fontSize,
    },
    resolveEmoji(r.label),
    paint.frame.header
  );
}
