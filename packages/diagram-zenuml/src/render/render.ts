/**
 * ZenUML SVG renderer (`SvgWriter`, DESIGN §7).
 * Paints the frame first, then the diagram layers from the background to the foreground.
 */
import type { RenderContext } from '@mermaid-js/core';
import { checkColor, translate, type SvgWriter } from '@mermaid-js/core/svg';
import { refBodyOffset } from '../layout/frame-tab.ts';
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
import { drawFrameTab } from './frame-tab.ts';
import { drawMessage } from './arrows.ts';
import { renderCoreGroup } from './core-group.ts';
import { renderCoreDivider } from './core-divider.ts';
import {
  drawCoreFragmentSection,
  drawFragmentGuard,
  drawFragmentHeader,
} from './fragment-header.ts';
import type { CommentRun } from '../layout/measure.ts';
import type { MessageLayout } from '../layout/types.ts';
import { paints, type ZenumlPaints } from './paint.ts';
import { drawParticipantSymbol } from './symbols.ts';
import { groupInk, inkPaint, type GroupInk } from './group-ink.ts';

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
  readonly ink?: GroupInk;
}

const LIFELINE_STROKE = 1;
const FRAME_STROKE = 1;

function drawGroups(scene: Scene): void {
  const { w, layout, paint, ctx } = scene;
  const gp = paint.group;
  if (!gp || layout.groups.length === 0) return;
  w.open('g', { class: 'zenuml-groups' });
  const frame = ctx.theme.rgba('zenumlFrameBkg');
  for (const g of layout.groups) renderCoreGroup(w, g, gp, ctx.warn, frame);
  w.close();
}

function drawLifelines(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.participants.length === 0) return;
  w.open('g', { class: 'zenuml-lifelines' });
  for (const p of layout.participants) {
    if (p.bottomY <= p.lifelineTopY) continue;
    const x = p.centerX + 0.5;
    const line = inkPaint(scene.ink?.('lifeline', x, x), paint.lifeline);
    w.leaf('line', {
      class: 'zenuml-lifeline',
      'data-id': p.id,
      x1: p.centerX + 0.5,
      y1: p.lifelineTopY,
      x2: p.centerX + 0.5,
      y2: Math.ceil(p.bottomY),
      stroke: line.color,
      filter: line.filter,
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

function drawRefContent(w: SvgWriter, f: FragmentLayout, paint: ZenumlPaints): void {
  if (!f.refTitle) return;
  // The body begins past the first covered lifeline and has 8px of right padding.
  const x = centreX(f.rect) + refBodyOffset(f.refContentInset ?? 0);
  w.label(f.refTitle, x, centreY(f.rect) + 2, {
    class: 'zenuml-ref-label',
    'data-id': f.ast,
    fill: paint.actor.text,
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
    x: f.rect.x + 0.5,
    y: f.rect.y + 0.5,
    width: f.rect.width - 1,
    height: f.rect.height - 1,
    rx: 3.5,
    fill: f.refTitle ? paint.frame.fill : 'none',
    stroke: paint.fragment.border,
    'stroke-width': FRAME_STROKE,
  });
  drawFragmentHeader(w, f, paint);
  drawRefContent(w, f, paint);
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

function drawDividers(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (layout.dividers.length === 0) return;
  w.open('g', { class: 'zenuml-dividers' });
  for (const d of layout.dividers) renderCoreDivider(w, d, paint.divider);
  w.close();
}

const COMMENT_CODE_FILL = checkColor('#f9f2f4');
const HTTP_METHOD_PAINT = new Map([
  ['get', checkColor('#2f3d89')],
  ['post', checkColor('#0d4b3b')],
  ['delete', checkColor('#7e1e23')],
]);

function drawCommentSpan(w: SvgWriter, span: CommentRun, dark: boolean): void {
  const fill = !dark && span.httpMethod ? HTTP_METHOD_PAINT.get(span.httpMethod) : undefined;
  if (
    span.bold ||
    span.italic ||
    span.underline ||
    span.strike ||
    span.attrs ||
    span.isolated ||
    span.dx ||
    fill
  ) {
    let decoration = span.attrs?.['text-decoration'];
    if (span.underline) decoration = span.strike ? 'underline line-through' : 'underline';
    else if (span.strike) decoration = 'line-through';
    w.open('tspan', {
      ...span.attrs,
      'font-weight': span.bold ? 'bold' : span.attrs?.['font-weight'],
      'font-style': span.italic ? 'italic' : span.attrs?.['font-style'],
      'text-decoration': decoration,
      dx: span.dx,
      fill,
    });
    w.text(span.text);
    w.close();
  } else {
    w.text(span.text);
  }
}

function drawComments(scene: Scene): void {
  const { w, layout, paint, ctx } = scene;
  const dark = ctx.theme.dark;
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
      if (!dark) {
        c.labelBox.codeBoxes?.forEach((boxes, index) => {
          for (const box of boxes) {
            w.leaf('rect', {
              class: 'zenuml-comment-code',
              x: c.rect.x + box.x,
              y: baseline + index * lineHeight - 16,
              width: box.width,
              height: 22,
              rx: 2,
              fill: COMMENT_CODE_FILL,
              opacity: 0.5,
            });
          }
        });
      }
      w.open('text', {
        class: 'zenuml-comment-text comment-text',
        fill: paint.comment,
        opacity: 0.5,
      });
      c.labelBox.lines.forEach((line, index) => {
        w.open('tspan', { x: c.rect.x, y: baseline + index * lineHeight });
        if (line.length === 0) w.text(' ');
        for (const span of line) drawCommentSpan(w, span, dark);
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
  for (const layer of ordered)
    for (const message of layer) drawMessage(w, message, paint, scene.ink);
  w.close();
}

function drawParticipants(scene: Scene, created: boolean): void {
  const { w, layout, paint, m, ctx } = scene;
  const participants = layout.participants.filter((p) => (p.createdY !== undefined) === created);
  if (participants.length === 0) return;
  // Registering the named pack opts this Mermaid instance into host artwork.
  const artwork = ctx.iconPacks?.get('zenuml');
  const icon = ctx.iconPacks?.state('zenuml') === undefined ? undefined : ctx.icon;
  w.open('g', { class: 'zenuml-participants' });
  for (const p of participants) {
    w.open('g', {
      class: `zenuml-participant zenuml-participant-${p.kind}`,
      'data-id': p.id,
      'data-ast': p.isImplicitStarter ? undefined : p.ast,
    });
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
}

function drawTitle(scene: Scene): void {
  const { w, layout, paint } = scene;
  if (!layout.title || !paint.title) return;
  const { box, text, y, tabRect } = layout.title;
  if (tabRect) {
    drawFrameTab(
      w,
      tabRect,
      { class: 'zenuml-frame-header-bg', fill: paint.frame.fill },
      { class: 'zenuml-frame-header', stroke: paint.frame.border },
      3
    );
  }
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
  const ink = layout.groups.some((group) => group.color !== undefined)
    ? groupInk(ctx.theme, layout.groups)
    : undefined;
  const scene: Scene = { w, model, layout, ctx, paint, m, ink };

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
  drawDividers(scene);
  drawComments(scene);
  w.close();
  w.close();
}
