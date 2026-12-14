/**
 * Message lines, self-call loops, inline arrowheads (no `<defs>`/`<marker>`), and sequence
 * number badges for the ZenUML SVG renderer.
 */
import {
  scale,
  transforms,
  translate,
  type Attrs,
  type Paint,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import type { MessageLayout } from '../layout/index.ts';
import { drawCoreText } from './core-text.ts';
import { drawCoreCreation, drawCoreSelfCall } from './core-msg.ts';
import { renderCoreSelfReturn } from './core-return.ts';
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
  const { rect, text } = badge;
  w.leaf(
    'rect',
    {
      ...rect,
      x: rect.x,
      width: rect.width,
      class: 'zenuml-seq-num-badge',
      rx: 2,
      fill: paint.sequence,
      'fill-opacity': 0.1,
    },
    'full'
  );
  w.open(
    'text',
    {
      class: 'zenuml-seq-num',
      'font-size': 12,
      fill: paint.sequence,
      x: rect.x + rect.width - 4,
      y: rect.y + 12,
      'text-anchor': 'end',
    },
    'full'
  );
  w.text(text);
  w.close();
}

// Ported from ZenUML Core's SVG message renderer (MIT, see LICENSE-ZENUML-CORE).
// Keeping the original viewport matters: the path is inset from the end of the shaft.
function drawMessageHead(
  w: SvgWriter,
  kind: 'filled' | 'open',
  endX: number,
  shaftY: number,
  ltr: boolean,
  color: Paint
): void {
  const path = w.path().moveTo(1, 1.25).lineTo(6.15, 4.5).lineTo(1, 7.75);
  if (kind === 'filled') path.close();
  w.open(
    'svg',
    {
      class: `zenuml-arrowhead zenuml-arrowhead-${kind}`,
      x: ltr ? endX - 7 : endX,
      y: shaftY - 5.5,
      width: 7,
      height: 10,
      viewBox: [0, 0, 7, 9],
      overflow: 'visible',
    },
    'full'
  );
  w.open('g', { transform: ltr ? undefined : transforms(scale(-1, 1), translate(-7, 0)) });
  w.leaf('path', {
    d: path.done(),
    transform: translate(1, 0.5),
    'stroke-linecap': 'round',
    'stroke-width': MESSAGE_STROKE,
    stroke: color,
    fill: kind === 'filled' ? color : 'none',
  });
  w.close();
  w.close();
}

function drawMessageLabel(w: SvgWriter, msg: MessageLayout, paint: ZenumlPaints): void {
  const attrs: Attrs = {
    class: 'zenuml-message-label',
    'data-id': msg.ast,
    fill: paint.message.text,
    'font-size': paint.message.fontSize,
  };
  const [line] = msg.labelBox.lines;
  const span = line?.[0];
  if (
    !msg.selfLoop &&
    (msg.label === '' ||
      (msg.labelBox.lines.length === 1 && line?.length === 1 && span && !span.style))
  ) {
    const returned = msg.kind === 'return';
    drawCoreText(
      w,
      {
        ...attrs,
        x: msg.labelX,
        y: returned ? Math.floor(msg.y) - 3 : msg.y - 2.5,
        'text-anchor': 'middle',
      },
      span?.text ?? ''
    );
    return;
  }
  w.label(msg.labelBox, msg.labelX, msg.labelY, attrs);
}

/** Regular returns use a separate paint pass and a shorter, freestanding tip. */
function drawReturnArrow(w: SvgWriter, msg: MessageLayout, paint: ZenumlPaints): void {
  const direction = Math.sign(msg.toX - msg.fromX);
  const shaftY = Math.floor(msg.y) + 0.5;
  const shoulder = msg.toX - direction * HEAD_LENGTH;
  w.leaf(
    'line',
    {
      class: 'zenuml-message-line zenuml-message-dashed',
      x1: msg.fromX,
      y1: shaftY,
      x2: msg.toX,
      y2: shaftY,
      stroke: paint.message.line,
      'stroke-width': MESSAGE_STROKE,
      'stroke-dasharray': paint.dash.message,
      'shape-rendering': 'crispEdges',
    },
    'full'
  );
  w.leaf(
    'polyline',
    {
      class: 'zenuml-arrowhead zenuml-arrowhead-open',
      points: [
        shoulder,
        shaftY - HEAD_HALF_WIDTH,
        msg.toX,
        shaftY,
        shoulder,
        shaftY + HEAD_HALF_WIDTH,
      ],
      transform: translate(direction, 0),
      fill: 'none',
      stroke: paint.message.line,
      'stroke-width': MESSAGE_STROKE,
      'stroke-linecap': 'round',
    },
    'full'
  );
}

/** Draws a single ZenUML message: label, line/self-loop, inline arrowhead, and optional sequence number. */
export function drawMessage(w: SvgWriter, msg: MessageLayout, paint: ZenumlPaints): void {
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

  if (msg.kind === 'create') {
    drawCoreCreation(w, msg, paint);
    w.close();
    return;
  }

  if (msg.coreSelfTop !== undefined) {
    drawCoreSelfCall(w, msg, paint, msg.coreSelfTop);
    drawSequenceNumber(w, msg, paint);
    w.close();
    return;
  }

  if (msg.kind === 'return' && msg.from === msg.to) {
    renderCoreSelfReturn(w, msg, paint);
    w.close();
    return;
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
  } else if (msg.kind === 'return') {
    drawReturnArrow(w, msg, paint);
  } else {
    const ltr = msg.toX >= msg.fromX;
    const startX = msg.fromX + (ltr ? 1 : 0);
    const tipX = msg.toX + (ltr ? 0 : 1);
    w.leaf(
      'line',
      {
        ...lineAttrs,
        x1: startX,
        y1: msg.y,
        x2: tipX,
        y2: msg.y,
        'shape-rendering': 'crispEdges',
      },
      'full'
    );
    drawMessageHead(w, arrowHead, tipX, msg.y, ltr, paint.message.line);
  }

  drawMessageLabel(w, msg, paint);
  drawSequenceNumber(w, msg, paint);
  w.close();
}
