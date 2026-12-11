// Draws a laid-out pie chart through the SvgWriter (spec #288 T4, DESIGN §7). The layout
// (`layoutPie`) placed everything; this file only paints it, in v12's order: the outer circle,
// the slices and their percentages about the pie's centre, the title, then one legend row per
// section. v12's class names are kept (`pieOuterCircle`, `pieCircle`, `highlighted`,
// `highlightedOnHover`, `slice`, `pieTitleText`, `legend`). Each section's legend row is the
// one element that carries its `data-ast` (every section has a row, shown or not); the slice
// and its percentage carry `data-id` only (pitfall 12).
import type { RenderContext } from '@mermaid-js/core';
import { scale, translate, type SvgWriter } from '@mermaid-js/core/svg';
import { centreX, centreY, openSvgRoot } from '@mermaid-js/shared/svg/document';
import { slicePath } from '../layout/index.ts';
import type { PieLayout } from '../layout/index.ts';
import type { PieModel } from '../model.ts';
import { paints, type Paints } from './paint.ts';

/** What the renderer reads from the render context. */
export type PieRenderContext = Pick<
  RenderContext,
  'config' | 'theme' | 'warn' | 'idPrefix' | 'version'
>;

/**
 * `highlightSlice: hover` draws nothing extra in the SVG (D222); one warning per render says so
 * unless a registered extension claims `'hover'` (D811).
 */
export const PIE_HOVER_IGNORED = 'PIE_HOVER_IGNORED';

/** A highlighted slice is opaque (v12 `.highlighted { opacity: 1 }`). */
const OPAQUE = 1;

/** Writes the whole `<svg>` document for a laid-out pie chart. */
export function renderPie(
  model: PieModel,
  layout: PieLayout,
  ctx: PieRenderContext,
  w: SvgWriter
): void {
  if (layout.hover && !model.hoverClaimed)
    ctx.warn({
      code: PIE_HOVER_IGNORED,
      message:
        'pie.highlightSlice "hover" is accepted but draws nothing extra: the SVG has no hover styles',
      path: 'pie.highlightSlice',
    });
  const paint = paints(
    ctx.theme,
    layout.legend.map((r) => r.colour),
    layout.title !== undefined,
    layout.slices.length === 0
  );
  openRoot(model, layout, ctx, w);
  drawPie(layout, paint, w);
  if (layout.title)
    w.label(layout.title.text, centreX(layout.title), centreY(layout.title), {
      class: 'pieTitleText',
      fill: paint.title,
      'font-size': layout.fonts.title.size,
    });
  for (const row of layout.legend) {
    w.open('g', { class: 'legend', 'data-id': row.ast, 'data-ast': row.ast });
    // The swatch is outlined as its slice where the slot has an outline of its own (D909), else
    // in its fill, at the SVG default width (v12).
    const { fill, stroke } = paint.slot(row.colour);
    w.leaf('rect', {
      ...row.swatch,
      fill,
      stroke: stroke ?? fill,
      'stroke-width': stroke === undefined ? undefined : paint.legendStrokeWidth,
    });
    // Left-aligned at the row's text start, as v12's start-anchored text.
    w.label({ ...row.label.text, left: true }, centreX(row.label), centreY(row.label), {
      fill: paint.legend,
      'font-size': layout.fonts.legend.size,
    });
    w.close();
  }
  w.close();
}

/** The outer circle, the slices and the percentages, in a group at the pie's centre. */
function drawPie(layout: PieLayout, paint: Paints, w: SvgWriter): void {
  const { center } = layout;
  w.open('g', { transform: translate(center.x, center.y) });
  w.leaf('circle', {
    class: 'pieOuterCircle',
    cx: 0,
    cy: 0,
    r: layout.outerRadius,
    fill: 'none',
    stroke: paint.outerStroke,
    'stroke-width': layout.outerStrokeWidth,
  });
  // v12's classes: every slice under `hover`, else the named one.
  const marked = layout.hover ? 'pieCircle highlightedOnHover' : 'pieCircle highlighted';
  for (const s of layout.slices) {
    const highlighted = s.highlighted;
    const slot = paint.slot(s.colour);
    w.leaf('path', {
      class: layout.hover || highlighted ? marked : 'pieCircle',
      'data-id': s.ast,
      d: slicePath(s, layout.innerRadius, layout.radius),
      transform: highlighted ? scale(layout.highlightScale) : undefined,
      fill: slot.fill,
      stroke: slot.stroke ?? paint.stroke,
      'stroke-width': layout.strokeWidth,
      opacity: highlighted ? OPAQUE : paint.opacity,
    });
  }
  for (const s of layout.slices)
    w.label(s.percent.text, centreX(s.percent) - center.x, centreY(s.percent) - center.y, {
      class: 'slice',
      'data-id': s.ast,
      fill: paint.section,
      'font-size': layout.fonts.section.size,
    });
  w.close();
}

/** The `<svg>` root with its title and description (R-A11Y-1, D133). */
function openRoot(model: PieModel, layout: PieLayout, ctx: PieRenderContext, w: SvgWriter): void {
  const { theme, config } = ctx;
  // Read before the root style is written, so it declares its alias.
  const font = theme.font();
  openSvgRoot(w, ctx, {
    name: 'pie',
    viewBox: layout.bounds,
    maxWidth: config.pie?.useMaxWidth !== false,
    title: model.accTitle,
    desc: model.accDescr,
    attrs: { 'font-family': font },
  });
}
