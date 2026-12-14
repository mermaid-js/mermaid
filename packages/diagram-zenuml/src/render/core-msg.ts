import { drawCoreText } from './core-text.ts';
// From ZenUML Core src/svg/components/{message,creation,numbering}.ts.
// Copyright (c) 2022 Peng Xiao. MIT license, see ../../LICENSE-ZENUML-CORE.
import { scale, transforms, translate, checkStyle, type SvgWriter } from '@mermaid-js/core/svg';
import type { MessageLayout } from '../layout/types.ts';
import { resolveEmoji } from '../emoji.ts';
import type { ZenumlPaints } from './paint.ts';

const dashed = checkStyle(['stroke-dasharray:6,4']).shape['stroke-dasharray'];

export function drawCoreSelfCall(
  w: SvgWriter,
  msg: MessageLayout,
  paint: ZenumlPaints,
  top: number
): void {
  const x = msg.fromX;
  const isAsync = msg.kind === 'async';
  const path = w
    .path()
    .moveTo(0, 2)
    .lineTo(26, 2)
    .quadTo(28, 2, 28, 4)
    .lineTo(28, 13)
    .quadTo(28, 15, 26, 15)
    .lineTo(isAsync ? 1 : 14, 15)
    .done();
  w.open('svg', {
    x: x + 1,
    y: top + (isAsync ? 20 : 14),
    width: 30,
    height: 24,
    viewBox: [0, 0, 30, 24],
  });
  w.leaf('path', {
    d: path,
    fill: 'none',
    stroke: paint.message.line,
    'stroke-width': 1,
    class: 'self-call-line',
  });
  w.open('g', { transform: translate(isAsync ? 0 : 7, 10) });
  w.open('svg', { height: 10, width: 7, viewBox: [0, 0, 7, 9] });
  w.open('g', { transform: transforms(scale(-1, 1), translate(-7, 0)) });
  const tip = w.path().moveTo(1, 1.25).lineTo(6.15, 4.5).lineTo(1, 7.75);
  if (!isAsync) tip.close();
  w.leaf('path', {
    d: tip.done(),
    stroke: paint.message.line,
    fill: isAsync ? 'none' : paint.message.line,
    'stroke-linecap': 'round',
    'stroke-width': 1,
  });
  w.close();
  w.close();
  w.close();
  w.close();
  drawCoreText(
    w,
    {
      x: x + 6,
      y: top + (isAsync ? 15 : 12),
      'text-anchor': 'start',
      fill: paint.message.text,
      'font-size': paint.message.fontSize,
      class: 'zenuml-message-label message-label',
    },
    resolveEmoji(msg.label.trim())
  );
}

export function drawCoreCreation(w: SvgWriter, msg: MessageLayout, paint: ZenumlPaints): void {
  const rtl = msg.toX < msg.fromX;
  const fromX = msg.fromX + (rtl ? 0 : 1);
  const points = rtl ? 1 : -1;
  const { toX, y } = msg;
  w.leaf(
    'line',
    {
      x1: fromX,
      y1: y,
      x2: toX,
      y2: y,
      stroke: paint.message.line,
      'stroke-width': 1,
      'stroke-dasharray': dashed,
      'shape-rendering': 'crispEdges',
      class: 'message-line',
    },
    'full'
  );
  w.leaf(
    'polyline',
    {
      points: [toX + points * 5.15, y - 3.25, toX, y, toX + points * 5.15, y + 3.25],
      transform: translate(rtl ? -1 : 1, 0),
      fill: 'none',
      stroke: paint.message.line,
      'stroke-linecap': 'round',
    },
    'full'
  );
  const labelX = fromX + (toX - fromX) / 2 + (rtl ? 3.5 : -3);
  w.open(
    'text',
    {
      x: labelX,
      y: y - 3,
      fill: paint.message.text,
      'font-size': paint.message.fontSize,
      'text-anchor': 'middle',
      class: 'zenuml-message-label message-label',
    },
    'full'
  );
  const payload = /^«(.+)»$/.exec(msg.label)?.[1];
  if (payload && payload !== 'create') {
    w.open('tspan');
    w.text('«');
    w.close();
    w.open('tspan', { dx: 4 });
    w.text(payload);
    w.close();
    w.open('tspan', { dx: 4 });
    w.text('»');
    w.close();
  } else {
    w.open('tspan');
    w.text(msg.label);
    w.close();
  }
  w.close();
  if (msg.sequenceBadge) {
    w.open(
      'text',
      {
        x: Math.min(fromX, toX) - 4,
        y: y - 3,
        'text-anchor': 'end',
        'font-size': 12,
        fill: paint.sequence,
        class: 'zenuml-seq-num seq-number',
      },
      'full'
    );
    w.text(msg.sequenceBadge.text);
    w.close();
  }
}
