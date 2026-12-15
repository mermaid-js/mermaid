import { checkedPathData } from '@mermaid-js/core/svg/glyph';
import {
  pathBuilder,
  translate,
  type Attrs,
  type PathData,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import type { ZenumlParticipantKind } from '../model.ts';
import type { ParticipantSymbolScene } from '../render/symbols.ts';
import { drawCoreRobustnessIcon } from './robustness.ts';

const FIGURE_STROKE = 1;
export const STACK_OFFSET = 5;

function boxAttrs(s: ParticipantSymbolScene): Attrs {
  return {
    class: 'zenuml-actor-box',
    fill: s.paint.actor.fill,
    stroke: s.paint.actor.stroke,
    'stroke-width': s.paint.actor.strokeWidth,
  };
}

function figureAttrs(s: ParticipantSymbolScene): Attrs {
  return {
    fill: s.paint.actor.fill,
    stroke: s.paint.actor.stroke,
    'stroke-width': FIGURE_STROKE,
  };
}

export function glyphBandHeight(s: ParticipantSymbolScene): number {
  return (
    s.p.glyphBand ??
    (s.paint.actor.glyphBand > 0 ? s.paint.actor.glyphBand : s.m.glyphClassicHeight)
  );
}

export function drawParticipantBox(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const r = s.paint.actor.radius;
  w.leaf('rect', {
    ...boxAttrs(s),
    x: p.x + 0.5,
    y: y + 0.5,
    width: Math.max(0, p.width - 1),
    height: Math.max(0, p.height - 1),
    rx: r,
    ry: r,
  });
}

function drawCollections(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const r = s.paint.actor.radius;
  const h = Math.max(12, p.height - STACK_OFFSET);
  w.open('g');
  w.leaf('rect', {
    ...boxAttrs(s),
    x: p.x + STACK_OFFSET,
    y,
    width: p.width - STACK_OFFSET,
    height: h,
    rx: r,
    ry: r,
  });
  w.leaf('rect', {
    ...boxAttrs(s),
    x: p.x,
    y: y + STACK_OFFSET,
    width: p.width - STACK_OFFSET,
    height: h,
    rx: r,
    ry: r,
  });
  w.close();
}

function withFigureGroup(s: ParticipantSymbolScene, draw: () => void): void {
  s.w.open('g', figureAttrs(s));
  draw();
  s.w.close();
}

interface QueueGeom {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly rx: number;
  readonly ry: number;
}

function queueShellPath(w: SvgWriter, g: QueueGeom): PathData {
  return w
    .path()
    .moveTo(g.left, g.top)
    .arcTo(g.rx, g.ry, 0, false, false, g.left, g.bottom)
    .lineTo(g.right, g.bottom)
    .arcTo(g.rx, g.ry, 0, false, false, g.right, g.top)
    .close()
    .done();
}

function queueCapPath(w: SvgWriter, g: QueueGeom): PathData {
  return w
    .path()
    .moveTo(g.right, g.top)
    .arcTo(g.rx, g.ry, 0, false, false, g.right, g.bottom)
    .done();
}

function drawQueue(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const rx = Math.min(10, p.width / 6);
  const g: QueueGeom = {
    left: p.x + rx,
    right: p.x + p.width - rx,
    top: y,
    bottom: y + p.height,
    rx,
    ry: p.height / 2,
  };
  w.open('g', boxAttrs(s));
  w.leaf('path', { d: queueShellPath(w, g) });
  w.leaf('path', { d: queueCapPath(w, g) });
  w.close();
}

// Source: first-party redraw in ZenUML Core src/assets/database.svg, 57c989e2e (MIT).
function drawCoreDatabase({ w, paint }: ParticipantSymbolScene): void {
  w.open('g', { fill: 'none', stroke: paint.actor.text, 'stroke-width': 1 });
  w.leaf('ellipse', { cx: 12, cy: 4.5, rx: 9.75, ry: 2.75 });
  const shell = w
    .path()
    .moveTo(2.25, 4.5)
    .lineTo(2.25, 19.5)
    .arcTo(9.75, 2.75, 0, false, false, 21.75, 19.5)
    .lineTo(21.75, 4.5);
  w.leaf('path', { d: shell.done() });
  for (const y of [9.5, 14.5]) {
    w.leaf('path', {
      d: w.path().moveTo(2.25, y).arcTo(9.75, 2.75, 0, false, false, 21.75, y).done(),
    });
  }
  w.close();
}

function drawDatabase(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const band = glyphBandHeight(s);
  if (band === 24) {
    drawCoreDatabase(s);
    return;
  }
  const cylW = Math.min(44, p.width * 0.5);
  const rx = cylW / 2;
  const ry = Math.min(7, band / 5);
  const h = Math.max(ry * 3, band - 4);
  const x0 = p.centerX - rx;
  const x1 = p.centerX + rx;
  const topY = y + 2 + ry;
  const botY = y + 2 + h - ry;
  const d = w
    .path()
    .moveTo(x0, topY)
    .arcTo(rx, ry, 0, false, false, x1, topY)
    .arcTo(rx, ry, 0, false, false, x0, topY)
    .lineTo(x0, botY)
    .arcTo(rx, ry, 0, false, false, x1, botY)
    .lineTo(x1, topY)
    .done();
  w.leaf('path', { ...boxAttrs(s), d });
}

function drawActor(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const band = glyphBandHeight(s);
  if (band === 24) {
    w.open('g', { fill: 'none', stroke: s.paint.actor.text, 'stroke-width': 1 });
    drawCoreActorPath(w);
    w.close();
    return;
  }
  const cx = p.centerX;
  const headR = Math.min(8, band * 0.2);
  const headCy = y + headR + 2;
  const neckY = headCy + headR;
  const armY = neckY + band * 0.16;
  const hipY = neckY + band * 0.4;
  const footY = y + band - 2;
  const armSpan = headR * 1.8;
  const legSpan = headR * 1.4;
  w.open('g', figureAttrs(s));
  w.leaf('circle', { cx, cy: headCy, r: headR });
  w.leaf('line', { x1: cx, y1: neckY, x2: cx, y2: hipY });
  w.leaf('line', { x1: cx - armSpan, y1: armY, x2: cx + armSpan, y2: armY });
  w.leaf('line', { x1: cx, y1: hipY, x2: cx - legSpan, y2: footY });
  w.leaf('line', { x1: cx, y1: hipY, x2: cx + legSpan, y2: footY });
  w.close();
}

function drawBoundary(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const band = glyphBandHeight(s);
  if (band === 24) return drawCoreRobustnessIcon(w, 'boundary', s.paint.actor.text);
  const r = Math.min(16, (band - 6) / 2);
  const cx = p.centerX + r * 0.35;
  const cy = y + band / 2;
  const barX = cx - r * 2.1;
  w.open('g', figureAttrs(s));
  w.leaf('line', { x1: barX, y1: cy - r * 0.75, x2: barX, y2: cy + r * 0.75 });
  w.leaf('line', { x1: barX, y1: cy, x2: cx - r, y2: cy });
  w.leaf('circle', { cx, cy, r });
  w.close();
}

function drawControl(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const band = glyphBandHeight(s);
  if (band === 24) return drawCoreRobustnessIcon(w, 'control', s.paint.actor.text);
  const r = Math.min(16, (band - 8) / 2);
  const cx = p.centerX;
  const cy = y + band / 2 + 2;
  const tipY = cy - r;
  w.open('g', figureAttrs(s));
  w.leaf('circle', { cx, cy, r });
  w.leaf('polyline', {
    points: [cx + 5, tipY - 5, cx - 2, tipY, cx + 5, tipY + 5],
    fill: 'none',
  });
  w.close();
}

function drawEntity(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const band = glyphBandHeight(s);
  if (band === 24) return drawCoreRobustnessIcon(w, 'entity', s.paint.actor.text);
  const r = Math.min(16, (band - 6) / 2);
  const cy = y + band / 2;
  withFigureGroup(s, () => {
    w.leaf('circle', { cx: p.centerX, cy, r });
    w.leaf('line', { x1: p.centerX - r, y1: cy + r, x2: p.centerX + r, y2: cy + r });
  });
}

// Source: ZenUML Core src/assets/actor.svg (MIT). Keep the static vector
// in its authored local coordinates, independently of diagram placement.
const CORE_ACTOR_PATHS = [
  checkedPathData(
    'M15.5489 4.19771C15.5489 5.18773 15.1485 6.13721 14.4358 6.83726C13.7231 7.53731 12.7565 7.93058 11.7486 7.93058C10.7407 7.93058 9.77403 7.53731 9.06133 6.83726C8.34863 6.13721 7.94824 5.18773 7.94824 4.19771C7.94824 3.20768 8.34863 2.25822 9.06133 1.55818C9.77403 0.858126 10.7407 0.464844 11.7486 0.464844C12.7565 0.464844 13.7231 0.858126 14.4358 1.55818C15.1485 2.25822 15.5489 3.20768 15.5489 4.19771Z'
  ),
  checkedPathData(
    'M6.54883 11.2152L17.2025 11.2073M11.7471 8.06641V19.5806V8.06641ZM11.7471 19.4385L6.79789 23.5738L11.7471 19.4385ZM11.7551 19.4385L17.1864 23.3055L11.7551 19.4385Z'
  ),
];

function drawCoreActorPath(w: SvgWriter): void {
  w.leaf('path', {
    d: pathBuilder()
      .moveTo(15.5489, 4.19771)
      .curveTo(15.5489, 5.18773, 15.1485, 6.13721, 14.4358, 6.83726)
      .curveTo(13.7231, 7.53731, 12.7565, 7.93058, 11.7486, 7.93058)
      .curveTo(10.7407, 7.93058, 9.77403, 7.53731, 9.06133, 6.83726)
      .curveTo(8.34863, 6.13721, 7.94824, 5.18773, 7.94824, 4.19771)
      .curveTo(7.94824, 3.20768, 8.34863, 2.25822, 9.06133, 1.55818)
      .curveTo(9.77403, 0.858126, 10.7407, 0.464844, 11.7486, 0.464844)
      .curveTo(12.7565, 0.464844, 13.7231, 0.858126, 14.4358, 1.55818)
      .curveTo(15.1485, 2.25822, 15.5489, 3.20768, 15.5489, 4.19771)
      .close()
      .done(),
  });
  w.leaf('path', {
    d: pathBuilder()
      .moveTo(6.54883, 11.2152)
      .lineTo(17.2025, 11.2073)
      .moveTo(11.7471, 8.06641)
      .lineTo(11.7471, 19.5806)
      .lineTo(11.7471, 8.06641)
      .close()
      .moveTo(11.7471, 19.4385)
      .lineTo(6.79789, 23.5738)
      .lineTo(11.7471, 19.4385)
      .close()
      .moveTo(11.7551, 19.4385)
      .lineTo(17.1864, 23.3055)
      .lineTo(11.7551, 19.4385)
      .close()
      .done(),
  });
}

function drawStarter(s: ParticipantSymbolScene): void {
  drawParticipantBox(s);
  if (!s.p.isImplicitStarter) return;
  const { w, p, y, paint } = s;
  const x = p.centerX - 14;
  const top = y + (p.height - 24) / 2;
  w.open('g', {
    class: 'zenuml-starter',
    transform: translate(x, top),
    fill: 'none',
    stroke: paint.starter,
  });
  if (Number.isInteger(x) && Number.isInteger(top)) {
    for (const d of CORE_ACTOR_PATHS) w.leaf('path', { d });
  } else {
    drawCoreActorPath(w);
  }
  w.close();
}

export const SHAPE_DRAWERS: Readonly<
  Record<ZenumlParticipantKind, (s: ParticipantSymbolScene) => void>
> = {
  participant: drawParticipantBox,
  cloud: drawParticipantBox,
  collections: drawCollections,
  queue: drawQueue,
  database: drawDatabase,
  actor: drawActor,
  boundary: drawBoundary,
  control: drawControl,
  entity: drawEntity,
  starter: drawStarter,
};
