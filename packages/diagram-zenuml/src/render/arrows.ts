/**
 * Message lines, self-call loops, inline arrowheads (no `<defs>`/`<marker>`), and sequence
 * number badges for the ZenUML SVG renderer.
 */
import type { Attrs, Paint, SvgWriter } from '@mermaid-js/core/svg';
import type { MessageLayout, ZenumlMetrics } from '../layout/index.ts';
import type { ZenumlPaints } from './paint.ts';

const MESSAGE_STROKE = 1.5;
const HEAD_LENGTH = 9;
const HEAD_HALF_WIDTH = 4.5;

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

function drawSequenceNumber(
  w: SvgWriter,
  msg: MessageLayout,
  paint: ZenumlPaints,
  m: ZenumlMetrics
): void {
  if (msg.sequenceNumber === undefined || m.numberRadius <= 0) return;
  const dir = msg.selfLoop || msg.toX >= msg.fromX ? 1 : -1;
  const cx = msg.fromX + dir * m.numberOffsetX;
  const cy = msg.y;
  const text = String(msg.sequenceNumber);
  w.leaf('circle', {
    class: 'zenuml-seq-num-circle',
    cx,
    cy,
    r: m.numberRadius,
    fill: paint.message.line,
  });
  w.open('text', {
    class: 'zenuml-seq-num',
    x: cx,
    y: cy + 3.5,
    'font-size': text.length > 2 ? 9 : 11,
    'font-weight': 'bold',
    'text-anchor': 'middle',
    fill: paint.actor.fill,
  });
  w.text(text);
  w.close();
}

/** Draws a single ZenUML message: label, line/self-loop, inline arrowhead, and optional sequence number. */
export function drawMessage(
  w: SvgWriter,
  msg: MessageLayout,
  paint: ZenumlPaints,
  m: ZenumlMetrics
): void {
  const lineAttrs: Attrs = {
    class: msg.dashed ? 'zenuml-message-line zenuml-message-dashed' : 'zenuml-message-line',
    fill: 'none',
    stroke: paint.message.line,
    'stroke-width': MESSAGE_STROKE,
    'stroke-dasharray': msg.dashed ? paint.dash.message : undefined,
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
    drawArrowhead(w, msg.arrowHead, msg.toX, bottom, Math.PI, paint.message.line);
  } else {
    const ltr = msg.toX >= msg.fromX;
    const trim = msg.arrowHead === 'filled' ? m.arrowGap : 0;
    const stopX = ltr ? msg.toX - trim : msg.toX + trim;
    w.leaf('line', {
      ...lineAttrs,
      x1: msg.fromX,
      y1: msg.y,
      x2: stopX,
      y2: msg.y,
    });
    drawArrowhead(w, msg.arrowHead, msg.toX, msg.y, ltr ? 0 : Math.PI, paint.message.line);
  }

  drawSequenceNumber(w, msg, paint, m);
  w.close();
}
