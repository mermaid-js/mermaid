import { drawCoreText } from './core-text.ts';
// Derived from ZenUML Core src/svg/components/return.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../THIRD_PARTY_NOTICES.
import type { SvgWriter } from '@mermaid-js/core/svg';
import { drawReturnIcon } from '../icons/return.ts';
import { resolveEmoji } from '../emoji.ts';
import type { MessageLayout } from '../layout/types.ts';
import type { ZenumlPaints } from './paint.ts';

/** A self return has an icon and label and does not draw a second call loop. */
export function renderCoreSelfReturn(w: SvgWriter, r: MessageLayout, paint: ZenumlPaints): void {
  const iconSize = 12;
  const iconMargin = 4;
  const iconX = r.fromX + iconMargin;
  const iconY = r.y - 12;
  const labelX = iconX + iconSize + iconMargin;
  const labelY = r.y - 1;
  drawReturnIcon(w, iconX, iconY, iconSize, paint.message.text);
  drawCoreText(
    w,
    {
      x: labelX,
      y: labelY,
      'text-anchor': 'start',
      class: 'zenuml-message-label return-label',
      fill: paint.message.text,
      'font-size': paint.message.fontSize,
    },
    resolveEmoji(r.label)
  );
}
