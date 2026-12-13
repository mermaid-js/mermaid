/**
 * Message lines, self-call loops, inline arrowheads (no `<defs>`/`<marker>`), and sequence
 * number badges for the ZenUML SVG renderer.
 */
import type { Attrs, Paint, SvgWriter } from '@mermaid-js/core/svg';
import type { MessageLayout, ZenumlMetrics } from '../layout/index.ts';
import type { ZenumlPaints } from './paint.ts';

const MESSAGE_STROKE = 1;
const HEAD_LENGTH = 5.15;
const HEAD_HALF_WIDTH = 3.25;

function drawArrowhead(
  w: SvgWriter,
  kind: 'filled' | 'open',
  tipX: number,
  tipY: number,
  angle: number,
  color: Paint
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const bx1 = tipX - HEAD_LENGTH * cos - HEAD_HALF_WIDTH * sin;
  const by1 = tipY - HEAD_LENGTH * sin + HEAD_HALF_WIDTH * cos;
  const bx2 = tipX - HEAD_LENGTH * cos + HEAD_HALF_WIDTH * sin;
  const by2 = tipY - HEAD_LENGTH * sin - HEAD_HALF_WIDTH * cos;

  if (kind === 'filled') {
    w.leaf('polygon', {
      class: 'zenuml-arrowhead zenuml-arrowhead-filled',
      points: [tipX, tipY, bx1, by1, bx2, by2],
      fill: color,
      stroke: color,
      'stroke-width': 1,
    });
  } else {
    w.leaf('polyline', {
      class: 'zenuml-arrowhead zenuml-arrowhead-open',
      points: [bx1, by1, tipX, tipY, bx2, by2],
      fill: 'none',
      stroke: color,
      'stroke-width': MESSAGE_STROKE,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    });
  }
}

function drawSequenceNumber(w: SvgWriter, msg: MessageLayout, paint: ZenumlPaints): void {
  const badge = msg.sequenceBadge;
  if (!badge) return;
  const { rect, box } = badge;
  const x = rect.x + rect.width / 2;
  w.leaf('rect', {
    ...rect,
    class: 'zenuml-seq-num-badge',
    rx: 2,
    fill: paint.sequence,
    'fill-opacity': 0.1,
  });
  w.label(box, x, rect.y + 12 + box.height / 2 - box.baseline, {
    class: 'zenuml-seq-num',
    'font-size': 12,
    fill: paint.sequence,
  });
}

/** Draws a single ZenUML message: label, line/self-loop, inline arrowhead, and optional sequence number. */
export function drawMessage(
  w: SvgWriter,
  msg: MessageLayout,
  paint: ZenumlPaints,
  m: ZenumlMetrics
): void {
  const dashed = msg.dashed || msg.kind === 'create';
  const arrowHead = msg.kind === 'create' ? 'open' : msg.arrowHead;
  const lineAttrs: Attrs = {
    class: dashed ? 'zenuml-message-line zenuml-message-dashed' : 'zenuml-message-line',
    fill: 'none',
    stroke: paint.message.line,
    'stroke-width': MESSAGE_STROKE,
    'stroke-dasharray': dashed ? paint.dash.message : undefined,
  };

  w.open('g', {
    class: `zenuml-message zenuml-message-${msg.kind}`,
    'data-id': msg.ast,
    'data-ast': msg.ast,
  });

  if (msg.label !== '') {
    w.label(msg.labelBox, msg.labelX, msg.labelY, {
      class: 'zenuml-message-label',
      'data-id': msg.ast,
      fill: paint.message.text,
      'font-size': paint.message.fontSize,
    });
  }

  if (msg.selfLoop) {
    const { right, bottom } = msg.selfLoop;
    const corner = Math.min(6, (bottom - msg.y) / 3, (right - msg.fromX) / 3);
    const d = w
      .path()
      .moveTo(msg.fromX, msg.y)
      .lineTo(right - corner, msg.y)
      .quadTo(right, msg.y, right, msg.y + corner)
      .lineTo(right, bottom - corner)
      .quadTo(right, bottom, right - corner, bottom)
      .lineTo(msg.toX, bottom)
      .done();
    w.leaf('path', { ...lineAttrs, d });
    drawArrowhead(w, arrowHead, msg.toX, bottom, Math.PI, paint.message.line);
  } else {
    const ltr = msg.toX >= msg.fromX;
    const trim = arrowHead === 'filled' ? m.arrowGap : 0;
    const startX = msg.fromX + (ltr ? 1 : 0);
    const tipX = msg.toX + (ltr || msg.kind === 'create' ? 0 : 1);
    const stopX = ltr ? tipX - trim : tipX + trim;
    w.leaf('line', {
      ...lineAttrs,
      x1: startX,
      y1: msg.y,
      x2: stopX,
      y2: msg.y,
    });
    drawArrowhead(w, arrowHead, tipX, msg.y - 0.5, ltr ? 0 : Math.PI, paint.message.line);
  }

  drawSequenceNumber(w, msg, paint);
  w.close();
}
