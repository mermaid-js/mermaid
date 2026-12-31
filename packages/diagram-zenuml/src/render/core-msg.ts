// Adapted from https://github.com/mermaid-js/zenuml-core (MIT).
// Copyright (c) 2022 Peng Xiao. See THIRD_PARTY_NOTICES.
// Changed: use Mermaid models, measurement and SVG primitives.
import { drawCoreText } from './core-text.ts';
// From ZenUML Core src/svg/components/{message,creation,numbering}.ts.
import { scale, transforms, translate, type SvgWriter } from '@mermaid-js/core/svg';
import { CORE_SELF_CALL, HEAD_LENGTH, HEAD_HALF_WIDTH } from '../layout/metrics.ts';
import type { MessageLayout } from '../layout/types.ts';
import { resolveEmoji } from '../emoji.ts';
import type { ZenumlPaints } from './paint.ts';
import { inkPaint, labelInk, type GroupInk } from './group-ink.ts';

export function drawCoreSelfCall(
  w: SvgWriter,
  msg: MessageLayout,
  paint: ZenumlPaints,
  top: number,
  ink?: GroupInk
): void {
  const x = msg.fromX;
  const isAsync = msg.kind === 'async';
  const { arrowTop, labelBaseline } = CORE_SELF_CALL[isAsync ? 'async' : 'sync'];
  const loop = inkPaint(ink?.('arrow', x + 1, x + 29), paint.message.line);
  const tipX = x + (isAsync ? 1 : 8);
  const arrow = inkPaint(ink?.('arrow', tipX, tipX + 7), paint.message.line);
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
    y: top + arrowTop,
    width: 30,
    height: 24,
    viewBox: [0, 0, 30, 24],
  });
  w.leaf('path', {
    d: path,
    fill: 'none',
    stroke: loop.color,
    filter: loop.filter,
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
    stroke: arrow.color,
    filter: arrow.filter,
    fill: isAsync ? 'none' : arrow.color,
    'stroke-linecap': 'round',
    'stroke-width': 1,
  });
  w.close();
  w.close();
  w.close();
  w.close();
  const attrs = {
    x: x + 6,
    y: top + labelBaseline,
    'text-anchor': 'start',
    ...labelInk(ink, x + 6, msg.labelBox.width, paint.message.text, 'start'),
    'font-size': paint.message.fontSize,
    class: 'zenuml-message-label message-label',
  } as const;
  const signature = resolveEmoji(msg.label.trim());
  const assignment = msg.selfAssignment;
  if (!assignment) {
    drawCoreText(w, attrs, signature, paint.frame.header);
    return;
  }
  w.open('text', attrs);
  for (const [text, textX] of [
    [assignment.name, undefined],
    ['=', assignment.equalsX],
    [signature, assignment.signatureX],
  ] as const) {
    w.open('tspan', { x: textX });
    w.text(text);
    w.close();
  }
  w.close();
}

export function drawCoreCreation(
  w: SvgWriter,
  msg: MessageLayout,
  paint: ZenumlPaints,
  ink?: GroupInk
): void {
  const rtl = msg.toX < msg.fromX;
  const fromX = msg.fromX + (rtl ? 0 : 1);
  const points = rtl ? 1 : -1;
  const { toX, y } = msg;
  const shaft = inkPaint(ink?.('arrow', fromX, toX), paint.message.line);
  const edge = toX + (rtl ? -1 : 1);
  const head = inkPaint(ink?.('arrow', edge, edge + points * HEAD_LENGTH), paint.message.line);
  w.leaf('line', {
    x1: fromX,
    y1: y,
    x2: toX,
    y2: y,
    stroke: shaft.color,
    filter: shaft.filter,
    'stroke-width': 1,
    'stroke-dasharray': paint.dash.message,
    class: 'message-line',
  });
  w.leaf('polyline', {
    points: [
      toX + points * HEAD_LENGTH,
      y - HEAD_HALF_WIDTH,
      toX,
      y,
      toX + points * HEAD_LENGTH,
      y + HEAD_HALF_WIDTH,
    ],
    transform: translate(rtl ? -1 : 1, 0),
    fill: 'none',
    stroke: head.color,
    filter: head.filter,
    'stroke-linecap': 'round',
  });
  const labelX = fromX + (toX - fromX) / 2 + (rtl ? 3.5 : -3);
  w.open('text', {
    x: labelX,
    y: y - 3,
    ...labelInk(ink, labelX, msg.labelBox.width, paint.message.text, 'middle'),
    'font-size': paint.message.fontSize,
    'text-anchor': 'middle',
    class: 'zenuml-message-label message-label',
  });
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
    const numberX = Math.min(fromX, toX) - 4;
    w.open('text', {
      x: numberX,
      y: y - 3,
      'text-anchor': 'end',
      'font-size': 12,
      ...labelInk(
        ink,
        numberX,
        msg.sequenceBadge.rect.width - 8,
        paint.sequence,
        'end',
        'without-badge'
      ),
      class: 'zenuml-seq-num seq-number',
    });
    w.text(msg.sequenceBadge.text);
    w.close();
  }
}
