/**
 * Participant symbol shapes for the ZenUML SVG renderer (D152).
 * Branches only on `glyphBand > 0` (from `zenumlGlyphBand`), never on theme name or `look`.
 */
import type { RenderContext } from '@mermaid-js/core';
import {
  translate,
  type Attrs,
  type Paint,
  type PathData,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import { GLYPH_KINDS, type ParticipantLayout, type ZenumlMetrics } from '../layout/index.ts';
import type { ZenumlParticipantKind } from '../model.ts';
import { resolveAuthorColor, type ZenumlPaints } from './paint.ts';

export interface ParticipantSymbolScene {
  readonly w: SvgWriter;
  readonly p: ParticipantLayout;
  readonly y: number;
  readonly paint: ZenumlPaints;
  readonly m: ZenumlMetrics;
  readonly warn: RenderContext['warn'];
}

const FIGURE_STROKE = 1;
const STACK_OFFSET = 5;

function boxFill(s: ParticipantSymbolScene): Paint {
  return resolveAuthorColor(s.p.color, s.p.ast, s.paint.actor.fill, s.warn);
}

function boxAttrs(s: ParticipantSymbolScene): Attrs {
  return {
    class: 'zenuml-actor-box',
    fill: boxFill(s),
    stroke: s.paint.actor.stroke,
    'stroke-width': s.paint.actor.strokeWidth,
  };
}

function figureAttrs(s: ParticipantSymbolScene): Attrs {
  return {
    fill: boxFill(s),
    stroke: s.paint.actor.stroke,
    'stroke-width': FIGURE_STROKE,
  };
}

function glyphBandHeight(s: ParticipantSymbolScene): number {
  return (
    s.p.glyphBand ??
    (s.paint.actor.glyphBand > 0 ? s.paint.actor.glyphBand : s.m.glyphClassicHeight)
  );
}

function drawParticipantBox(s: ParticipantSymbolScene): void {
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

function drawDatabase(s: ParticipantSymbolScene): void {
  const { w, p, y } = s;
  const band = glyphBandHeight(s);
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
  const r = Math.min(16, (band - 6) / 2);
  const cy = y + band / 2;
  withFigureGroup(s, () => {
    w.leaf('circle', { cx: p.centerX, cy, r });
    w.leaf('line', { x1: p.centerX - r, y1: cy + r, x2: p.centerX + r, y2: cy + r });
  });
}

function drawStarter(s: ParticipantSymbolScene): void {
  drawParticipantBox(s);
  if (!s.p.isImplicitStarter) return;
  const { w, p, y, paint } = s;
  const x = p.centerX;
  const top = y + 8;
  w.open('g', { class: 'zenuml-starter', fill: 'none', stroke: paint.starter, 'stroke-width': 1 });
  w.leaf('circle', { cx: x, cy: top + 4, r: 4 });
  w.leaf('line', { x1: x - 5, y1: top + 11, x2: x + 5, y2: top + 11 });
  w.leaf('line', { x1: x, y1: top + 8, x2: x, y2: top + 19 });
  w.leaf('line', { x1: x, y1: top + 19, x2: x - 5, y2: top + 23 });
  w.leaf('line', { x1: x, y1: top + 19, x2: x + 5, y2: top + 23 });
  w.close();
}

const SHAPE_DRAWERS: Readonly<Record<ZenumlParticipantKind, (s: ParticipantSymbolScene) => void>> =
  {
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

interface LabelItem {
  readonly box: ParticipantLayout['labelBox'];
  readonly small: boolean;
}

function participantLabelItems(p: ParticipantLayout): LabelItem[] {
  const items: LabelItem[] = [];
  if (p.badgeBox) items.push({ box: p.badgeBox, small: true });
  if (p.stereotypeBox) items.push({ box: p.stereotypeBox, small: true });
  items.push({ box: p.labelBox, small: false });
  return items;
}

function labelStackStartY(s: ParticipantSymbolScene, totalH: number): number {
  const { p, y } = s;
  if (p.kind === 'collections') {
    const boxH = Math.max(12, p.height - STACK_OFFSET);
    return y + STACK_OFFSET + (boxH - totalH) / 2;
  }
  return y + (p.height - totalH) / 2;
}

function drawParticipantLabels(s: ParticipantSymbolScene): void {
  const { w, p, paint, m } = s;
  if (p.isImplicitStarter) return;

  const cx =
    p.kind === 'collections'
      ? p.x + (p.width - STACK_OFFSET) / 2
      : p.centerX + (GLYPH_KINDS.has(p.kind) ? (glyphBandHeight(s) + 4) / 2 : 0);
  const items = participantLabelItems(p);
  const totalH =
    items.reduce((sum, item) => sum + item.box.height, 0) +
    (items.length - 1) * m.participantLineGap;

  let cursorY = labelStackStartY(s, totalH);
  for (const item of items) {
    w.label(item.box, cx, cursorY + item.box.height / 2, {
      class: item.small ? 'zenuml-actor-meta' : 'zenuml-actor-label',
      'data-id': p.id,
      fill: paint.actor.text,
      'font-weight': 'normal',
    });
    cursorY += item.box.height + m.participantLineGap;
  }
}

/** Draws a participant shape and its stacked labels (`@Annotator`, `<<stereotype>>`, name). */
export function drawParticipantSymbol(
  scene: ParticipantSymbolScene,
  position: 'top' | 'bottom'
): void {
  const { w, p } = scene;
  w.open('g', {
    class: `zenuml-participant-box zenuml-participant-${position} zenuml-kind-${p.kind}`,
    'data-id': p.id,
  });
  if (GLYPH_KINDS.has(p.kind)) {
    drawParticipantBox(scene);
    const band = glyphBandHeight(scene);
    w.open('g', {
      class: 'zenuml-participant-icon',
      transform: translate(p.x + 4, scene.y + (p.height - band) / 2),
    });
    SHAPE_DRAWERS[p.kind]({
      ...scene,
      y: 0,
      p: { ...p, x: 0, centerX: band / 2, width: band, height: band },
    });
    w.close();
  } else {
    SHAPE_DRAWERS[p.kind](scene);
  }
  drawParticipantLabels(scene);
  w.close();
}
