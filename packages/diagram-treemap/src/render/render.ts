// Draws a laid-out treemap through the SvgWriter (spec #428 T4, DESIGN §7). The layout
// (`layoutTreemap`) placed everything in the diagram's coordinates; this file only paints it, in
// v12's order (`renderer.ts`): the title, then in `g.treemapContainer` one `g.treemapSection` per
// section (d3's breadth-first order) and one `g.treemapLeafGroup` per leaf (d3's `leaves()`).
// v12's class names are kept; a leaf group is `treemapNode treemapLeafGroup leaf<i> <class>`
// without v12's trailing `x` (D403). No `<style>` (but `theme: 'auto'`'s), no `clipPath`, no
// transform: the layout keeps text inside its box (D405) and every box is absolute. A label of
// several lines or styled runs (#1368) is drawn by `w.label`, as core lays it out.
//
// Each section's and leaf's group carries `data-ast`; its rects and texts `data-id` only
// (pitfall 12). The in-text title's text carries both. A `classDef`'s styles are checked
// (R-SEC-2) and written as attributes after v12's own, so they win as v12's `!important` did:
// the shape's on the rect, the text's (`color` as `fill`) on the label and value.
import type { RenderContext } from '@mermaid-js/core';
import { checkStyle, type Attrs, type Paint, type SvgWriter } from '@mermaid-js/core/svg';
import { openSvgRoot } from '@mermaid-js/shared/svg/document';
import { treemapUseMaxWidth } from '../config.ts';
import {
  TREEMAP_METRICS as M,
  type TreemapLayout,
  type TreemapLeafLayout,
  type TreemapSectionLayout,
  type TreemapText,
} from '../layout/index.ts';
import { classStyles, type TreemapModel } from '../model.ts';
import { paints, type Paints } from './paint.ts';

/** What the renderer reads from the render context. */
export type TreemapRenderContext = Pick<
  RenderContext,
  'config' | 'theme' | 'warn' | 'idPrefix' | 'version'
>;

/** Pre-filtered checked styles for one class selector, cached once per render. */
interface CompiledClassStyle {
  readonly shape: Attrs;
  readonly text: Attrs;
  readonly hasShape: boolean;
  readonly hasFill: boolean;
  readonly hasText: boolean;
  readonly fontWeight: Attrs['font-weight'];
  readonly fontStyle: Attrs['font-style'];
}

const EMPTY_ATTRS: Attrs = Object.freeze({});
const EMPTY_CLASS_STYLE: CompiledClassStyle = Object.freeze({
  shape: EMPTY_ATTRS,
  text: EMPTY_ATTRS,
  hasShape: false,
  hasFill: false,
  hasText: false,
  fontWeight: undefined,
  fontStyle: undefined,
});

/** Writes the whole `<svg>` document for a laid-out treemap. */
export function renderTreemap(
  model: TreemapModel,
  layout: TreemapLayout,
  ctx: TreemapRenderContext,
  w: SvgWriter
): void {
  const paint = paints(ctx.theme, layout);
  const styles = classStyleCache(model, ctx);
  openRoot(model, layout, ctx, w);
  if (layout.title) {
    const ast = model.titleAstId;
    text(w, layout.title, {
      class: 'treemapTitle',
      'data-id': ast,
      'data-ast': ast,
      fill: paint.title,
    });
  }
  if (layout.sections.length + layout.leaves.length > 0) {
    w.open('g', { class: 'treemapContainer' });
    for (const s of layout.sections) drawSection(s, paint, styles(s.node.classSelector), w);
    for (const l of layout.leaves) drawLeaf(l, paint, styles(l.node.classSelector), w);
    w.close();
  }
  w.close();
}

/**
 * A class's text styles as v12 wrote them on labels (`styles2String`'s label styles): `color`
 * as the fill, the font and decoration; not `opacity`, which v12 put on the rect only, nor
 * `font-size`, which the layout already fitted from (the drawn size is the layout's).
 */
function compileClassStyle(raw: readonly string[], ctx: TreemapRenderContext): CompiledClassStyle {
  if (raw.length === 0) return EMPTY_CLASS_STYLE;
  const checked = checkStyle(raw, ctx.warn);
  const { opacity: _o, 'font-size': _s, ...rest } = checked.text as Record<string, unknown>;
  const textAttrs = rest as Attrs;
  return {
    shape: checked.shape,
    text: textAttrs,
    hasShape: Object.keys(checked.shape).length > 0,
    hasFill: checked.shape.fill !== undefined,
    hasText: Object.keys(textAttrs).length > 0,
    fontWeight: checked.text['font-weight'],
    fontStyle: checked.text['font-style'],
  };
}

/** A class's checked styles, once per class and render (so a dropped style warns once). */
function classStyleCache(
  model: TreemapModel,
  ctx: TreemapRenderContext
): (name: string | undefined) => CompiledClassStyle {
  if (model.classes.length === 0) return () => EMPTY_CLASS_STYLE;
  const cache = new Map<string, CompiledClassStyle>();
  return (name) => {
    if (name === undefined) return EMPTY_CLASS_STYLE;
    let compiled = cache.get(name);
    if (compiled === undefined) {
      compiled = compileClassStyle(classStyles(model, name), ctx);
      cache.set(name, compiled);
    }
    return compiled;
  };
}

/**
 * One line of text at the layout's point, anchor, baseline and size; a label of several lines or
 * styled runs (#1368) as core's label writer draws it, centred on its box.
 */
function text(w: SvgWriter, t: TreemapText, attrs: Attrs): void {
  if (t.block) {
    const { box } = t;
    w.label(t.block, box.x + box.width / 2, box.y + box.height / 2, {
      ...attrs,
      'font-size': t.font.size,
    });
    return;
  }
  w.open('text', {
    ...attrs,
    x: t.x,
    y: t.y,
    'text-anchor': t.anchor,
    'dominant-baseline': t.baseline,
    'font-size': t.font.size,
  });
  w.text(t.text);
  w.close();
}

/** Fast path for a plain single-line text element without class text styles. */
function plainLeafText(w: SvgWriter, t: TreemapText, cls: string, id: string, fill: Paint): void {
  w.open('text', {
    class: cls,
    'data-id': id,
    fill,
    x: t.x,
    y: t.y,
    'text-anchor': t.anchor,
    'dominant-baseline': t.baseline,
    'font-size': t.font.size,
  });
  w.text(t.text);
  w.close();
}

/** Fast path for a plain single-line section label (bold) or value (italic). */
function plainSectionText(
  w: SvgWriter,
  t: TreemapText,
  id: string,
  fill: Paint,
  isLabel: boolean
): void {
  w.open('text', {
    class: isLabel ? 'treemapSectionLabel' : 'treemapSectionValue',
    'data-id': id,
    fill,
    'font-weight': isLabel ? 'bold' : undefined,
    'font-style': isLabel ? undefined : 'italic',
    x: t.x,
    y: t.y,
    'text-anchor': t.anchor,
    'dominant-baseline': t.baseline,
    'font-size': t.font.size,
  });
  w.text(t.text);
  w.close();
}

function drawSectionTexts(
  s: TreemapSectionLayout,
  id: string,
  fill: Paint,
  style: CompiledClassStyle,
  w: SvgWriter
): void {
  if (s.label) {
    if (!style.hasText && !s.label.block) plainSectionText(w, s.label, id, fill, true);
    else
      text(w, s.label, {
        class: 'treemapSectionLabel',
        'data-id': id,
        fill,
        ...style.text,
        'font-weight': style.fontWeight ?? 'bold',
      });
  }
  if (s.valueText) {
    if (!style.hasText && !s.valueText.block) plainSectionText(w, s.valueText, id, fill, false);
    else
      text(w, s.valueText, {
        class: 'treemapSectionValue',
        'data-id': id,
        fill,
        ...style.text,
        'font-style': style.fontStyle ?? 'italic',
      });
  }
}

/**
 * A section (`renderer.ts:164-310`): the header band (no fill, no stroke), the rect at
 * `cScale`/`cScalePeer` of its name with the class's shape styles, the bold label and the
 * italic value, both at `cScaleLabel` of its name with the class's text styles.
 */
function drawSection(
  s: TreemapSectionLayout,
  paint: Paints,
  style: CompiledClassStyle,
  w: SvgWriter
) {
  const id = s.node.astId;
  const { header, box } = s;
  w.open('g', { class: 'treemapSection', 'data-id': id, 'data-ast': id });
  w.leaf('rect', {
    class: 'treemapSectionHeader',
    'data-id': id,
    x: header.x,
    y: header.y,
    width: header.width,
    height: header.height,
    fill: 'none',
    'fill-opacity': M.headerFillOpacity,
    'stroke-width': M.headerStroke,
  });
  const sectionRect: Attrs = {
    class: `treemapSection section${s.index}`,
    'data-id': id,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    fill: paint.fill(s.fill),
    // Tinted themes (D909) draw their own pre-mixed palette fills opaque, but an author's
    // `classDef` fill is a raw colour and keeps v12's translucent fill-opacity unless overridden (#9378).
    'fill-opacity': style.hasFill
      ? (paint.sectionFillOpacity ?? M.sectionFillOpacity)
      : paint.sectionFillOpacity,
    stroke: paint.peer(s.fill),
    'stroke-width': paint.strokes.section,
    'stroke-opacity': paint.sectionStrokeOpacity,
  };
  w.leaf('rect', style.hasShape ? { ...sectionRect, ...style.shape } : sectionRect);
  if (s.label || s.valueText) drawSectionTexts(s, id, paint.label(s.labelColor), style, w);
  w.close();
}

function drawLeafText(
  t: TreemapText,
  cls: string,
  id: string,
  fill: Paint,
  style: CompiledClassStyle,
  w: SvgWriter
): void {
  if (!style.hasText && !t.block) plainLeafText(w, t, cls, id, fill);
  else text(w, t, { class: cls, 'data-id': id, fill, ...style.text });
}

/**
 * A leaf (`renderer.ts:312-523`): the rect filled and stroked at `cScale` of its parent's name
 * (`transparent` at the top, D404) with the class's shape styles, the label and the value in the
 * leaf ink of that fill (`treemapLeafLabelColor` at the top, `cScaleLeafLabel<n>` inside a
 * section) with the class's text styles. v12 drew them at `cScaleLabel` of the leaf's own name,
 * a slot unrelated to the fill's (D898).
 */
function drawLeaf(l: TreemapLeafLayout, paint: Paints, style: CompiledClassStyle, w: SvgWriter) {
  const id = l.node.astId;
  const cls = l.node.classSelector;
  const { box } = l;
  w.open('g', {
    class: `treemapNode treemapLeafGroup leaf${l.index}${cls ? ` ${cls}` : ''}`,
    'data-id': id,
    'data-ast': id,
  });
  const leafRect: Attrs = {
    class: 'treemapLeaf',
    'data-id': id,
    x: box.x,
    y: box.y,
    width: box.width,
    height: box.height,
    fill: paint.leafFill(l.fill),
    'fill-opacity': style.hasFill
      ? (paint.leafFillOpacity ?? M.leafFillOpacity)
      : paint.leafFillOpacity,
    stroke: paint.leafStroke(l.fill),
    'stroke-width': paint.strokes.leaf,
  };
  w.leaf('rect', style.hasShape ? { ...leafRect, ...style.shape } : leafRect);
  if (l.label || l.valueText) {
    const fill = paint.leafLabel(l.fill);
    if (l.label) drawLeafText(l.label, 'treemapLabel', id, fill, style, w);
    if (l.valueText) drawLeafText(l.valueText, 'treemapValue', id, fill, style, w);
  }
  w.close();
}

/** The `<svg>` root with its title and description (R-A11Y-1, D133). */
function openRoot(
  model: TreemapModel,
  layout: TreemapLayout,
  ctx: TreemapRenderContext,
  w: SvgWriter
): void {
  const { theme, config } = ctx;
  // Read before the root style is written, so it declares its alias.
  const font = theme.font();
  openSvgRoot(w, ctx, {
    name: 'treemap',
    viewBox: layout.bounds,
    maxWidth: treemapUseMaxWidth(config.treemap),
    title: model.accTitle,
    desc: model.accDescr,
    attrs: { 'font-family': font },
  });
}
