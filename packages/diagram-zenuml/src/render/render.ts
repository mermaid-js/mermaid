/**
 * ZenUML SVG renderer (`SvgWriter`, DESIGN §7).
 * Paints the frame first, then the diagram layers from the background to the foreground.
 */
import type { RenderContext } from '@mermaid-js/core';
import { preciseNumber, translate, type SvgWriter } from '@mermaid-js/core/svg';
import { CORE_FRAME_HEADER } from '../layout/metrics.ts';
import { centreX, centreY, openSvgRoot } from '@mermaid-js/shared/svg/document';
import {
  zenumlMetrics,
  type FragmentLayout,
  type GroupLayout,
  type ZenumlLayout,
  type ZenumlMetrics,
} from '../layout/index.ts';
import type { ZenumlModel } from '../model.ts';
import { drawMessage } from './arrows.ts';
import { drawFragmentGuard, drawFragmentHeader } from './fragment-header.ts';
import type { MessageLayout } from '../layout/types.ts';
import { paints, resolveAuthorColor, type ZenumlPaints } from './paint.ts';
import { drawParticipantSymbol } from './symbols.ts';

/** Minimal render context slice required by `renderZenuml`. */
export type ZenumlRenderContext = Pick<
  RenderContext,
  'config' | 'theme' | 'warn' | 'idPrefix' | 'version' | 'units'
>;

interface Scene {
  readonly w: SvgWriter;
  readonly model: ZenumlModel;
  readonly layout: ZenumlLayout;
  readonly ctx: ZenumlRenderContext;
  readonly paint: ZenumlPaints;
  readonly m: ZenumlMetrics;
}

const LIFELINE_STROKE = 1;
const FRAME_STROKE = 1;
const TAB_CUT = 7;

function drawGroups(scene: Scene): void {
  const { w, layout, paint, m, ctx } = scene;
  const gp = paint.group;
  if (!gp || layout.groups.length === 0) return;
  w.open('g', { class: 'zenuml-groups' });
  for (const g of layout.groups) drawGroup(scene, g, gp, m, ctx.warn);
  w.close();
}

function drawGroup(
  scene: Scene,
  g: GroupLayout,
  gp: NonNullable<ZenumlPaints['group']>,
  m: ZenumlMetrics,
  warn: RenderContext['warn']
): void {
  const { w, paint } = scene;
  const fill = resolveAuthorColor(g.color, g.ast, gp.fill, warn);
  w.open('g', { class: 'zenuml-group', 'data-id': g.id, 'data-ast': g.ast });
  w.leaf('rect', {
    class: 'zenuml-group-rect',
    x: g.rect.x,
    y: g.rect.y,
    width: g.rect.width,
    height: g.rect.height,
    rx: 3,
    ry: 3,
    fill,
    'fill-opacity': 0.35,
    stroke: gp.stroke,
    'stroke-width': 1,
    'stroke-dasharray': paint.dash.fragment,
  });
  if (g.labelBox) {
    w.label(g.labelBox, centreX(g.rect), g.rect.y + m.groupPadTop + g.labelBox.height / 2, {
      class: 'zenuml-group-label',
      'data-id': g.id,
      fill: gp.text,
      'font-weight': 'normal',
    });
  }
  w.close();
}

function drawLifelines(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.participants.length === 0) return;
  w.open('g', { class: 'zenuml-lifelines' });
  for (const p of layout.participants) {
    if (p.bottomY <= p.lifelineTopY) continue;
    w.leaf('line', {
      class: 'zenuml-lifeline',
      'data-id': p.id,
      x1: p.centerX + 0.5,
      y1: p.lifelineTopY,
      x2: p.centerX + 0.5,
      y2: Math.ceil(p.bottomY),
      stroke: paint.lifeline,
      'stroke-width': LIFELINE_STROKE,
      'stroke-dasharray': paint.dash.lifeline,
      'stroke-dashoffset': 5,
      'shape-rendering': 'crispEdges',
    });
  }
  w.close();
}

function drawActivations(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.activations.length === 0) return;
  w.open('g', { class: 'zenuml-activations' });
  for (const act of [...layout.activations].sort((a, b) => a.rect.y - b.rect.y)) {
    w.leaf('rect', {
      class: `zenuml-activation zenuml-activation-${act.depth % 3}`,
      'data-id': act.ast,
      'data-ast': act.ast,
      x: act.rect.x + 0.5,
      y: act.rect.y + 0.5,
      width: Math.max(0, act.rect.width - 1),
      height: Math.max(0, act.rect.height - 1),
      rx: 1.5,
      ry: 1.5,
      fill: paint.activation.fill,
      stroke: paint.activation.stroke,
      'stroke-width': 1,
      'shape-rendering': 'crispEdges',
    });
  }
  w.close();
}

function drawTabPolygon(
  w: SvgWriter,
  x: number,
  y: number,
  width: number,
  height: number,
  paint: ZenumlPaints
): void {
  const cut = Math.min(TAB_CUT, height, width / 2);
  w.leaf('polygon', {
    class: 'zenuml-fragment-tab',
    points: [
      x,
      y,
      x + width,
      y,
      x + width,
      y + height - cut,
      x + width - cut,
      y + height,
      x,
      y + height,
    ],
    fill: paint.fragment.fill,
    stroke: paint.fragment.border,
    'stroke-width': 1,
  });
}

function drawFragment(scene: Scene, f: FragmentLayout): void {
  const { w, paint } = scene;
  w.open('g', {
    class: `zenuml-fragment zenuml-fragment-${f.fragment}`,
    'data-id': f.ast,
    'data-ast': f.ast,
  });
  w.leaf('rect', {
    class: 'zenuml-fragment-frame',
    x: preciseNumber(f.rect.x + 0.5),
    y: f.rect.y + 0.5,
    width: preciseNumber(f.rect.width - 1),
    height: f.rect.height - 1,
    rx: 3.5,
    fill: 'none',
    stroke: paint.fragment.border,
    'stroke-width': FRAME_STROKE,
  });
  drawFragmentHeader(w, f, paint);
  drawFragmentGuard(w, f, paint);
  for (const sec of f.sections) {
    const id = sec.ast ?? f.ast;
    w.open('g', { class: 'zenuml-fragment-section', 'data-id': id, 'data-ast': sec.ast });
    w.leaf('line', {
      class: 'zenuml-fragment-divider',
      x1: f.rect.x,
      y1: sec.y,
      x2: f.rect.x + f.rect.width,
      y2: sec.y,
      stroke: paint.fragment.border,
      'stroke-width': 1,
      'stroke-dasharray': paint.dash.section,
    });
    if (sec.labelBox && sec.labelX !== undefined && sec.labelY !== undefined) {
      w.label(sec.labelBox, sec.labelX, sec.labelY, {
        class: 'zenuml-fragment-section-label',
        'data-id': id,
        fill: paint.fragment.text,
      });
    }
    w.close();
  }
  w.close();
}

function drawFragments(scene: Scene): void {
  const { w, layout } = scene;
  if (layout.fragments.length === 0) return;
  w.open('g', { class: 'zenuml-fragments' });
  for (const f of layout.fragments) drawFragment(scene, f);
  w.close();
}

function drawRefs(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.refs.length === 0) return;
  w.open('g', { class: 'zenuml-refs' });
  for (const r of layout.refs) {
    w.open('g', { class: 'zenuml-ref', 'data-id': r.ast, 'data-ast': r.ast });
    w.leaf('rect', {
      class: 'zenuml-ref-frame',
      x: r.rect.x,
      y: r.rect.y,
      width: r.rect.width,
      height: r.rect.height,
      rx: 3,
      ry: 3,
      fill: paint.fragment.fill,
      stroke: paint.fragment.border,
      'stroke-width': FRAME_STROKE,
    });
    drawTabPolygon(w, r.tabRect.x, r.tabRect.y, r.tabRect.width, r.tabRect.height, paint);
    w.label(r.tabBox, centreX(r.tabRect), centreY(r.tabRect), {
      class: 'zenuml-ref-tab-label',
      'data-id': r.ast,
      fill: paint.fragment.text,
      'font-weight': 'normal',
    });
    w.label(
      r.labelBox,
      centreX(r.rect),
      r.rect.y + r.tabRect.height + (r.rect.height - r.tabRect.height) / 2,
      {
        class: 'zenuml-ref-label',
        'data-id': r.ast,
        fill: paint.fragment.text,
      }
    );
    w.close();
  }
  w.close();
}

function drawDividers(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.dividers.length === 0) return;
  w.open('g', { class: 'zenuml-dividers' });
  for (const d of layout.dividers) {
    w.open('g', { class: 'zenuml-divider', 'data-id': d.ast, 'data-ast': d.ast });
    w.leaf('line', {
      class: 'zenuml-divider-line',
      x1: d.x1,
      y1: d.y,
      x2: d.x2,
      y2: d.y,
      stroke: paint.divider.border,
      'stroke-width': 1,
    });
    w.leaf('rect', {
      class: 'zenuml-divider-box',
      x: d.labelRect.x,
      y: d.labelRect.y,
      width: d.labelRect.width,
      height: d.labelRect.height,
      rx: 4,
      ry: 4,
      fill: paint.divider.fill,
      stroke: paint.divider.border,
      'stroke-width': 1,
    });
    w.label(d.labelBox, centreX(d.labelRect), centreY(d.labelRect), {
      class: 'zenuml-divider-label',
      'data-id': d.ast,
      fill: paint.divider.text,
      'font-weight': 'normal',
    });
    w.close();
  }
  w.close();
}

function drawComments(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.comments.length === 0) return;
  w.open('g', { class: 'zenuml-comments' });
  for (const c of layout.comments) {
    w.open('g', { class: 'zenuml-comment', 'data-id': c.ast, 'data-ast': c.ast });
    w.label(c.labelBox, centreX(c.rect), centreY(c.rect), {
      class: 'zenuml-comment-text',
      'data-id': c.ast,
      fill: paint.comment,
      opacity: 0.5,
    });
    w.close();
  }
  w.close();
}

function drawMessages(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.messages.length === 0) return;
  const ordered: MessageLayout[][] = [[], [], [], []];
  for (const message of layout.messages) {
    let layer = message.selfLoop ? 1 : 0;
    if (message.kind === 'create') layer = 2;
    if (message.kind === 'return') layer = 3;
    ordered[layer]!.push(message);
  }
  w.open('g', { class: 'zenuml-messages' });
  for (const layer of ordered) for (const message of layer) drawMessage(w, message, paint);
  w.close();
}

function drawParticipants(scene: Scene, created: boolean): void {
  const { w, layout, paint, m, ctx } = scene;
  const participants = layout.participants.filter((p) => (p.createdY !== undefined) === created);
  if (participants.length === 0) return;
  w.open('g', { class: 'zenuml-participants' });
  for (const p of participants) {
    w.open('g', {
      class: `zenuml-participant zenuml-participant-${p.kind}`,
      'data-id': p.id,
      'data-ast': p.isImplicitStarter ? undefined : p.ast,
    });
    drawParticipantSymbol({ w, p, y: p.topY, paint, m, warn: ctx.warn }, 'top');
    if (layout.mirrorActors && !p.isImplicitStarter) {
      drawParticipantSymbol({ w, p, y: p.bottomY, paint, m, warn: ctx.warn }, 'bottom');
    }
    w.close();
  }
  w.close();
}

function drawFrame(scene: Scene): void {
  const { w, layout, paint } = scene;
  const { width, height } = layout.bounds;
  w.leaf('rect', {
    class: 'zenuml-frame-outline',
    x: 0,
    y: 0,
    width,
    height,
    rx: 4,
    fill: paint.frame.border,
  });
  w.leaf('rect', {
    class: 'zenuml-frame-background',
    x: 1,
    y: 1,
    width: Math.max(0, width - 2),
    height: Math.max(0, height - 2),
    rx: 3,
    fill: paint.frame.fill,
  });
  const ruleY = CORE_FRAME_HEADER - 0.5;
  w.leaf('line', {
    class: 'zenuml-frame-header',
    x1: 1,
    x2: width - 1,
    y1: ruleY,
    y2: ruleY,
    stroke: paint.frame.border,
    'stroke-width': 1,
    'shape-rendering': 'crispEdges',
  });
}

function drawTitle(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (!layout.title || !paint.title) return;
  const { box, text, y } = layout.title;
  if (box.lines.length === 1 && box.lines[0]?.length === 1 && box.lines[0][0]?.text === text) {
    w.open('text', {
      class: 'zenuml-title',
      x: 5,
      y,
      fill: paint.title,
      'dominant-baseline': 'central',
    });
    w.text(text);
    w.close();
  } else {
    w.label(box, 5 + box.width / 2, y, { class: 'zenuml-title', fill: paint.title });
  }
}

/** Writes the complete `<svg>` document for a laid-out ZenUML diagram. */
export function renderZenuml(
  model: ZenumlModel,
  layout: ZenumlLayout,
  ctx: ZenumlRenderContext,
  w: SvgWriter
): void {
  const paint = paints(ctx, layout);
  const m = zenumlMetrics(ctx.units, ctx.config.zenuml, ctx.theme);
  const scene: Scene = { w, model, layout, ctx, paint, m };

  openSvgRoot(w, ctx, {
    name: 'zenuml',
    viewBox: [0, 0, layout.bounds.width, layout.bounds.height],
    maxWidth: ctx.config.zenuml?.useMaxWidth !== false,
    title: model.accTitle,
    desc: model.accDescr,
    attrs: {
      'font-family': paint.fontFamily,
      'font-size': paint.fontSize,
    },
  });

  drawFrame(scene);
  drawTitle(scene);
  w.open('g', { class: 'zenuml-content', transform: translate(-layout.bounds.x, 0) });
  drawGroups(scene);
  drawLifelines(scene);
  drawParticipants(scene, false);
  drawActivations(scene);
  drawParticipants(scene, true);
  drawMessages(scene);
  drawFragments(scene);
  drawRefs(scene);
  drawDividers(scene);
  drawComments(scene);
  w.close();
  w.close();
}
