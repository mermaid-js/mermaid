/**
 * ZenUML SVG renderer (`SvgWriter`, DESIGN §7).
 * Paints the frame first, then the diagram layers from the background to the foreground.
 */
import type { RenderContext } from '@mermaid-js/core';
import { SMALL_CAPS_STYLE, translate, type LabelSpan, type SvgWriter } from '@mermaid-js/core/svg';
import { CORE_FRAME_HEADER } from '../layout/metrics.ts';
import { centreX, centreY, openSvgRoot } from '@mermaid-js/shared/svg/document';
import {
  zenumlMetrics,
  type FragmentLayout,
  type ZenumlLayout,
  type ZenumlMetrics,
} from '../layout/index.ts';
import type { ZenumlModel } from '../model.ts';
import { resolveEmoji } from '../emoji.ts';
import { drawMessage } from './arrows.ts';
import { renderCoreGroup } from './core-group.ts';
import { renderCoreDivider } from './core-divider.ts';
import {
  drawCoreFragmentSection,
  drawFragmentGuard,
  drawFragmentHeader,
} from './fragment-header.ts';
import type { MessageLayout, Rect } from '../layout/types.ts';
import { paints, type ZenumlPaints } from './paint.ts';
import { drawParticipantSymbol } from './symbols.ts';

/** Minimal render context slice required by `renderZenuml`. */
export type ZenumlRenderContext = Pick<
  RenderContext,
  'config' | 'theme' | 'warn' | 'idPrefix' | 'version' | 'units' | 'icon' | 'iconPacks'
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
  const { w, layout, paint, ctx } = scene;
  const gp = paint.group;
  if (!gp || layout.groups.length === 0) return;
  w.open('g', { class: 'zenuml-groups' });
  for (const g of layout.groups) renderCoreGroup(w, g, gp, ctx.warn);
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
  // Rounded crisp-edge corners rasterise in the local coordinate system. Use Core's
  // content origin to preserve the same coverage where Chromium rounds those corners.
  w.open('g', { class: 'zenuml-activations', transform: translate(0, CORE_FRAME_HEADER) });
  for (const act of [...layout.activations].sort((a, b) => a.rect.y - b.rect.y)) {
    w.leaf('rect', {
      class: `zenuml-activation zenuml-activation-${act.depth % 3}`,
      'data-id': act.ast,
      'data-ast': act.ast,
      x: act.rect.x + 0.5,
      y: act.rect.y + 0.5 - CORE_FRAME_HEADER,
      width: Math.max(0, act.rect.width - 1),
      height: Math.max(0, act.rect.height - 1),
      rx: 1.5,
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
  { x, y, width, height }: Rect,
  paint: ZenumlPaints,
  onFrame = false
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
    fill: onFrame ? paint.frame.fill : paint.fragment.fill,
    stroke: paint.fragment.border,
    'stroke-width': 1,
  });
}

function drawRefContent(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  const tab = f.tabRect;
  drawTabPolygon(
    w,
    { x: tab.x + 0.5, y: tab.y + 0.5, width: tab.width - 1, height: tab.height - 1 },
    paint,
    true
  );
  const numberInset = f.number === undefined ? 0 : (f.numberWidth ?? 0) + 8;
  w.open('text', {
    x: centreX(tab),
    y: centreY(tab) - 1.5,
    'text-anchor': 'middle',
    'dominant-baseline': 'central',
  });
  if (f.number !== undefined) {
    w.open('tspan', {
      class: 'zenuml-fragment-number',
      x: centreX(tab) - f.tabBox.width / 2 - 4,
      'font-size': 12,
      fill: paint.sequence,
    });
    w.text(f.number);
    w.close();
  }
  w.open('tspan', {
    class: 'zenuml-fragment-tab-label',
    'data-id': f.ast,
    x: centreX(tab) + numberInset / 2,
    fill: paint.fragment.text,
    style: SMALL_CAPS_STYLE,
  });
  w.text('Ref');
  w.close();
  w.close();
  if (f.refTitle) {
    // Core's tab is absolutely positioned. Its title is centered in the frame,
    // with a 2px offset from the 12px top and 8px bottom title margins.
    w.label(f.refTitle, centreX(f.rect), centreY(f.rect) + 2, {
      class: 'zenuml-ref-label',
      'data-id': f.ast,
      fill: paint.actor.text,
    });
  }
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
    x: f.rect.x + 0.5,
    y: f.rect.y + 0.5,
    width: f.rect.width - 1,
    height: f.rect.height - 1,
    rx: 3.5,
    fill: f.refTitle ? paint.frame.fill : 'none',
    stroke: paint.fragment.border,
    'stroke-width': FRAME_STROKE,
  });
  if (f.refTitle) {
    drawRefContent(w, f, paint);
    w.close();
    return;
  }
  drawFragmentHeader(w, f, paint);
  drawFragmentGuard(w, f, paint);
  for (const sec of f.sections) {
    const id = sec.ast ?? f.ast;
    w.open('g', { class: 'zenuml-fragment-section', 'data-id': id, 'data-ast': sec.ast });
    drawCoreFragmentSection(w, f, sec, paint);
    w.close();
  }
  w.close();
}

function drawFragments(scene: Scene): void {
  const { w, layout } = scene;
  const fragments = [...layout.fragments];
  for (const ref of layout.refs) {
    if (ref.coreFragment) fragments.push(ref.coreFragment);
  }
  if (fragments.length === 0) return;
  fragments.sort((a, b) => a.rect.y - b.rect.y || a.depth - b.depth);
  w.open('g', { class: 'zenuml-fragments' });
  for (const f of fragments) drawFragment(scene, f);
  w.close();
}

function drawRefs(scene: Scene): void {
  const { w, layout, paint } = scene;
  const refs = layout.refs.filter((r) => !r.coreFragment);
  if (refs.length === 0) return;
  w.open('g', { class: 'zenuml-refs' });
  for (const r of refs) {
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
    drawTabPolygon(w, r.tabRect, paint);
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
  for (const d of layout.dividers) renderCoreDivider(w, d, paint.divider);
  w.close();
}

function drawCommentSpan(w: SvgWriter, span: LabelSpan): void {
  if (span.bold || span.italic || span.underline || span.strike || span.attrs) {
    let decoration = span.attrs?.['text-decoration'];
    if (span.underline) decoration = span.strike ? 'underline line-through' : 'underline';
    else if (span.strike) decoration = 'line-through';
    w.open('tspan', {
      ...span.attrs,
      'font-weight': span.bold ? 'bold' : span.attrs?.['font-weight'],
      'font-style': span.italic ? 'italic' : span.attrs?.['font-style'],
      'text-decoration': decoration,
    });
    w.text(span.text);
    w.close();
  } else {
    w.text(span.text);
  }
}

function drawComments(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.comments.length === 0) return;
  w.open('g', { class: 'zenuml-comments' });
  for (const c of layout.comments) {
    w.open('g', { class: 'zenuml-comment', 'data-id': c.ast, 'data-ast': c.ast });
    if (
      c.baseline !== undefined &&
      c.lineHeight !== undefined &&
      !c.labelBox.lines.some((line) => line.some((span) => span.kind === 'box'))
    ) {
      const baseline = c.baseline;
      const lineHeight = c.lineHeight;
      w.open('text', {
        class: 'zenuml-comment-text comment-text',
        fill: paint.comment,
        opacity: 0.5,
      });
      c.labelBox.lines.forEach((line, index) => {
        w.open('tspan', { x: c.rect.x, y: baseline + index * lineHeight });
        if (line.length === 0) w.text(' ');
        for (const span of line) drawCommentSpan(w, span);
        w.close();
      });
      w.close();
    } else {
      w.label(c.labelBox, centreX(c.rect), centreY(c.rect), {
        class: 'zenuml-comment-text',
        'data-id': c.ast,
        fill: paint.comment,
        opacity: 0.5,
      });
    }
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
    const icon = ctx.config.zenuml?.hostIcons ? ctx.icon : undefined;
    const artwork = ctx.config.zenuml?.hostIcons ? ctx.iconPacks?.get('zenuml') : undefined;
    const participant = { w, p, paint, m, warn: ctx.warn, icon, artwork };
    drawParticipantSymbol({ ...participant, y: p.topY }, 'top');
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
  const resolved = resolveEmoji(text);
  const [line] = box.lines;
  if (box.lines.length === 1 && line && line.length === 1 && line[0]?.text === resolved) {
    w.open('text', {
      class: 'zenuml-title',
      x: 5,
      y,
      fill: paint.title,
      'dominant-baseline': 'central',
    });
    w.text(resolved);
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
