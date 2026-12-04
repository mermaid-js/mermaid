// Draws a laid-out class diagram through the SvgWriter (DESIGN §7, spec #126 T4). The structure
// follows v12's group classes (`clusters`, `edgePaths`, `edgeLabels`, `nodes`) as the flowchart
// renderer does; every class, member, relationship, namespace, note and interface drawn from
// the AST is one element with `data-id` and `data-ast` (R-SVG-2, -3, R-PARSE-8). What the
// boxes hold and where is `ClassLayout.class` (#155); this file only paints it.
import { pxProfile, type LayoutModelNode } from '@mermaid-js/core/layout';
import {
  checkLinkTarget,
  checkStyle,
  checkUrl,
  joinStyle,
  translate,
  type Attrs,
  type CheckedStyle,
  type OutlinePaint,
  type SafeValue,
  type SvgWriter,
} from '@mermaid-js/core/svg';
import {
  clickCursor,
  cls,
  openSvgRoot,
  paletteSlots,
  textElement,
  placeTitle,
  titledViewBox,
  type PaletteTint,
  type PlacedTitle,
} from '@mermaid-js/shared/svg/document';
import { grownBox } from '@mermaid-js/shared/layout/grown';
import { edgeLabel } from '@mermaid-js/shared/svg/graph';
import { routePath } from '@mermaid-js/shared/svg/route';
import type { MeasuredLabel } from '@mermaid-js/core/text';
import type {
  ClassBoxView,
  ClassEdgeView,
  ClassLayout,
  ClassPrepared,
  ClassRow,
  InterfaceView,
  NoteView,
} from '../layout/index.ts';
import { prepareClass } from '../layout/index.ts';
import type { ClassModel, ClassNode } from '../parser/index.ts';
import type { ClassRenderContext } from './context.ts';
import { marker, markers, markerTrim, type Markers } from './markers.ts';

// v12's dash patterns: `.edge-pattern-dashed` (relationships written `..`) and
// `.edge-pattern-dotted` (note edges).
const DASHED = '3' as SafeValue;
const DOTTED = '2' as SafeValue;
const DASH: Readonly<Record<string, SafeValue | undefined>> = { dashed: DASHED, dotted: DOTTED };
/** Room on each side of a relationship label's background (as the flowchart's). */

type ThemeOf = ClassRenderContext['theme'];
type Color = ReturnType<ThemeOf['color']>;
type Length = ReturnType<ThemeOf['length']>;

/** Every theme variable the body uses, looked up before the root is written. */
interface Paints {
  readonly font: ReturnType<ThemeOf['font']>;
  readonly fontSize: Length;
  /** `stroke` is the theme's gradient when `useGradient` is on (D182, v12 neo `classBox.ts`). */
  readonly box: { fill: Color; stroke: OutlinePaint; text: Color };
  /**
   * How far a divider's end is lifted: 0.01 when it is drawn with the gradient, else 0. A level
   * line has a zero-height box, which an objectBoundingBox gradient doesn't paint; v12 lifts it
   * by 0.001, the writer's precision is 0.01.
   */
  readonly lift: number;
  readonly strokeWidth: Length;
  /**
   * The theme's drop shadow, on class boxes, notes and namespaces only (v12 neo's `.outer-path`
   * and `.cluster rect`); `none` in the classic themes writes no filter.
   */
  readonly shadow: ReturnType<ThemeOf['filter']> | undefined;
  readonly line: Color;
  readonly markers: Markers;
  readonly note?: { fill: Color; stroke: Color; text: Color };
  readonly cluster?: { fill: Color; stroke: OutlinePaint; strokeWidth: Length; text: Color };
  /** Relationship labels and multiplicities, and the interface names. */
  readonly text?: Color;
  /** A relationship label's tag: its fill and the ink that reads on it (#1327). */
  readonly edgeLabel?: { fill: Color; text: Color };
  /** Multiplicities' font size (`classTerminalFontSize`, v12 11px). */
  readonly terminalSize?: Length;
  readonly slotOf: (order: number) => PaletteTint | undefined;
}

function paints(theme: ThemeOf, p: ClassPrepared): Paints {
  const strokeWidth = theme.length('strokeWidth');
  const line = theme.color('lineColor');
  const box = {
    fill: theme.color('mainBkg'),
    // v12 neo strokes class boxes and their dividers with the gradient; notes keep
    // noteBorderColor (v12 `note.ts` writes it as an inline `!important` style).
    stroke: theme.outline('nodeBorder'),
    // v12 `classText`: every class-diagram text but notes, namespace titles and relation
    // labels, whose tag takes `classEdgeLabelColor` (D713, D715).
    text: theme.color('classText'),
  };
  const shadow = theme.value('dropShadow') === 'none' ? undefined : theme.filter('dropShadow');
  const note =
    p.notes.length > 0
      ? {
          fill: theme.color('noteBkgColor'),
          stroke: theme.color('noteBorderColor'),
          text: theme.color('noteTextColor'),
        }
      : undefined;
  const cluster =
    p.groups.length > 0
      ? {
          fill: theme.color('clusterBkg'),
          stroke: theme.outline('clusterBorder'),
          strokeWidth: theme.length('clusterStrokeWidth'),
          text: theme.color('titleColor'),
        }
      : undefined;
  const labelled = p.edges.some((e) => e.label);
  const text =
    labelled || p.interfaces.length > 0 || p.edges.some((e) => e.startLabel ?? e.endLabel)
      ? box.text
      : undefined;
  const terminalSize = p.edges.some((e) => e.startLabel ?? e.endLabel)
    ? theme.length('classTerminalFontSize')
    : undefined;
  // The tag: class's own fill, the shared edgeLabelBackground unless set (D628, D715), and the
  // ink chosen against it (D713, #1327).
  const labelTag = labelled
    ? { fill: theme.color('classEdgeLabelBackground'), text: theme.color('classEdgeLabelColor') }
    : undefined;
  return {
    font: theme.font(),
    fontSize: theme.length('fontSize'),
    box,
    lift: theme.gradient() ? 0.01 : 0,
    strokeWidth,
    shadow,
    line,
    markers: markers(theme, line, box.fill),
    note,
    cluster,
    text,
    edgeLabel: labelTag,
    terminalSize,
    slotOf: paletteSlots(theme),
  };
}

/** What every section of one render draws from. */
interface Scene {
  readonly w: SvgWriter;
  readonly layout: ClassLayout;
  readonly p: ClassPrepared;
  readonly ctx: ClassRenderContext;
  readonly paint: Paints;
}

/** Writes the whole `<svg>` document for a laid-out class diagram. */
export function renderClass(
  model: ClassModel,
  layout: ClassLayout,
  ctx: ClassRenderContext,
  w: SvgWriter
): void {
  const p = layout.class ?? prepareClass(model, ctx);
  const scene: Scene = { w, layout, p, ctx, paint: paints(ctx.theme, p) };
  // v12's `classDiagramTitleText`: the root's size in `textColor`, `titleTopMargin` above the drawing (D652).
  const title = placeTitle(
    model.title,
    layout.width,
    ctx.config.class?.titleTopMargin ?? 25,
    ctx,
    ctx.theme.number('fontSize')
  );
  const ink = title && ctx.theme.color('textColor');
  openRoot(scene, model, classViewBox(layout, p, title));
  if (scene.paint.cluster) drawNamespaces(scene);
  // One `data-id` per relationship, on its line, its label and its multiplicities.
  const idOf = edgeIds(model);
  drawEdges(scene, idOf);
  w.open('g', { class: 'edgeLabels' });
  for (const e of p.edges) drawEdgeLabels(scene, e, idOf(e));
  w.close();
  w.open('g', { class: 'nodes', fill: scene.paint.box.text });
  const styles = styleCache(model, ctx);
  p.boxes.forEach((view, order) => drawClass(scene, view, order, styles(view.node)));
  for (const view of p.notes) drawNote(scene, view);
  for (const view of p.interfaces) drawInterface(scene, view);
  w.close();
  if (title && ink)
    w.label(title.label, title.x, title.y, { class: 'classDiagramTitleText', fill: ink });
  w.close();
}

/** Axis-aligned extents of a box in diagram coordinates. */
interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The extents of `base`, as `openSvgRoot` resolves it. */
function boxBounds(base: ReturnType<typeof titledViewBox>): Bounds {
  if (!('width' in base)) {
    const [x, y, w, h] = base;
    return { left: x, top: y, right: x + w, bottom: y + h };
  }
  const left = base.x ?? 0;
  const top = base.y ?? 0;
  return {
    left,
    top,
    right: left + Math.max(1, Math.ceil(base.width)),
    bottom: top + Math.max(1, Math.ceil(base.height)),
  };
}

/** `box` expanded to cover every placed multiplicity label. */
function multiplicityBounds(layout: ClassLayout, p: ClassPrepared, box: Bounds): Bounds {
  const b: Bounds = { ...box };
  const grow = (label: MeasuredLabel | undefined, pos: { x: number; y: number } | undefined) => {
    if (!label || !pos) return;
    b.left = Math.min(b.left, pos.x - label.width / 2);
    b.top = Math.min(b.top, pos.y - label.height / 2);
    b.right = Math.max(b.right, pos.x + label.width / 2);
    b.bottom = Math.max(b.bottom, pos.y + label.height / 2);
  };
  for (const e of p.edges) {
    const at = layout.edges.get(e.layoutId);
    if (!at) continue;
    grow(e.startLabel, at.startLabel);
    grow(e.endLabel, at.endLabel);
  }
  return b;
}

/**
 * The viewBox of the drawing and its front-matter title, grown to hold any multiplicity label
 * that extends past it (#1317). Diagrams whose multiplicities already sit inside the base box
 * keep that box untouched.
 */
function classViewBox(
  layout: ClassLayout,
  p: ClassPrepared,
  title: PlacedTitle | undefined
): ReturnType<typeof titledViewBox> {
  const base = titledViewBox(layout, title, 8);
  const box = boxBounds(base);
  const full = multiplicityBounds(layout, p, box);
  if (
    full.left === box.left &&
    full.top === box.top &&
    full.right === box.right &&
    full.bottom === box.bottom
  ) {
    return base;
  }
  const pad = p.graph.diagramPadding ?? 8;
  const left = full.left < box.left ? Math.floor(full.left - pad) : box.left;
  const top = full.top < box.top ? Math.floor(full.top - pad) : box.top;
  const right = full.right > box.right ? Math.ceil(full.right + pad) : box.right;
  const bottom = full.bottom > box.bottom ? Math.ceil(full.bottom + pad) : box.bottom;
  return [left, top, right - left, bottom - top] as const;
}

/** The `<svg>` root with its title and description (R-A11Y-1). */
function openRoot(
  { w, ctx, paint }: Scene,
  model: ClassModel,
  viewBox: ReturnType<typeof titledViewBox>
): void {
  openSvgRoot(w, ctx, {
    name: 'class',
    roleDescription: 'classDiagram',
    viewBox,
    maxWidth: ctx.config.class?.useMaxWidth !== false,
    title: model.accTitle,
    desc: model.accDescr,
    attrs: {
      'font-family': paint.font,
      'font-size': paint.fontSize,
    },
  });
}

/**
 * The checked style of a class, in v12's order: the `classDef`s of its CSS classes (v12's
 * generated `.name > *` rules), then its inline `style` (the model's `styles`, which already
 * holds the `classDef`s v12's `defineClass` copied in). A declaration is checked once: one
 * already inline is not repeated from the class rules, and the inline one wins as in v12. Each
 * list's comma pieces are joined first (D706), so a repeat is a whole declaration.
 */
function styleCache(model: ClassModel, ctx: ClassRenderContext): (node: ClassNode) => CheckedStyle {
  const defs = new Map<string, readonly string[]>();
  for (const sc of model.styleClasses)
    defs.set(sc.id, joinStyle(sc.styles.flatMap((s) => s.split(','))));
  const seen = new Map<string, CheckedStyle>();
  return (node) => {
    const own = joinStyle(node.styles);
    const inline = new Set(own.map((d) => d.trim()));
    const decls: string[] = [];
    const taken = new Set<string>();
    for (const c of node.classes) {
      for (const d of defs.get(c) ?? []) {
        const k = d.trim();
        if (inline.has(k) || taken.has(k)) continue;
        taken.add(k);
        decls.push(d);
      }
    }
    decls.push(...own);
    const key = decls.join(';');
    let style = seen.get(key);
    if (!style) seen.set(key, (style = checkStyle(decls, (w) => ctx.warn(w), true)));
    return style;
  };
}

/** The box a node was placed in, top-left corner first. */
function placed(box: LayoutModelNode): { x: number; y: number } {
  return { x: box.x - box.width / 2, y: box.y - box.height / 2 };
}

function drawNamespaces({ w, layout, p, paint }: Scene): void {
  const cluster = paint.cluster!;
  w.open('g', { class: 'clusters' });
  for (const g of p.groups) {
    const box = layout.groups.get(g.layoutId);
    if (!box) continue;
    w.open('g', { class: 'cluster namespace', 'data-id': g.id, 'data-ast': g.ast });
    w.outline('group', 'rect', {
      x: box.x - box.width / 2,
      y: box.y - box.height / 2,
      width: box.width,
      height: box.height,
      fill: cluster.fill,
      stroke: cluster.stroke,
      'stroke-width': cluster.strokeWidth,
      filter: paint.shadow,
    });
    w.label(g.label, box.title.x, box.title.y, { class: 'cluster-label', fill: cluster.text });
    w.close();
  }
  w.close();
}

/** v12's edge ids: `id_<from>_<to>_<n>` for the n-th relationship, `edgeNote<k>` for notes. */
function edgeIds(model: ClassModel): (e: ClassEdgeView) => string {
  const index = new Map(model.relations.map((r, i) => [r, i + 1]));
  return (e) =>
    e.relation
      ? `id_${e.relation.start.id}_${e.relation.end.id}_${index.get(e.relation) ?? 0}`
      : `edgeNote${e.note!.id.replace(/^note/, '')}`;
}

function drawEdges(scene: Scene, idOf: (e: ClassEdgeView) => string): void {
  const { w, layout, p, paint } = scene;
  w.open('g', {
    class: 'edgePaths',
    fill: 'none',
    stroke: paint.line,
    'stroke-width': paint.strokeWidth,
    'stroke-linecap': 'round',
  });
  for (const e of p.edges) {
    const route = layout.edges.get(e.layoutId);
    const pattern = e.kind === 'note' ? 'dotted' : e.line;
    w.open('g', {
      class: `edge relation edge-thickness-normal edge-pattern-${pattern}${
        e.kind === 'lollipop' ? ' lollipop' : ''
      }`,
      'data-id': idOf(e),
      // A note's AST node is drawn by its box; a relationship's, by its edge.
      'data-ast': e.kind === 'note' ? undefined : e.ast,
    });
    if (route && route.points.length > 1) {
      const path = routePath(
        w,
        route.points,
        // A curve the engine asks for (grid, D878) wins.
        route.curve ?? (e.source === e.target ? 'rounded' : p.curve),
        markerTrim(e.startMarker, paint.markers),
        markerTrim(e.endMarker, paint.markers),
        route.radius
      );
      // Paint comes from the `edgePaths` group (stroke, width, no fill).
      w.outline('edge', 'path', {
        d: path.d,
        'stroke-dasharray': DASH[pattern],
        // v12 drew patterned edges with butt caps; round caps would close the dashes' gaps.
        'stroke-linecap': pattern === 'solid' ? undefined : 'butt',
      });
      marker(
        w,
        e.startMarker,
        { x: path.sx, y: path.sy, dx: path.sdx, dy: path.sdy },
        paint.markers
      );
      marker(w, e.endMarker, { x: path.ex, y: path.ey, dx: path.edx, dy: path.edy }, paint.markers);
    }
    w.close();
  }
  w.close();
}

function drawEdgeLabels({ w, layout, ctx, paint }: Scene, e: ClassEdgeView, id: string): void {
  const at = layout.edges.get(e.layoutId);
  if (!at) return;
  // The middle label is a tag bordered in the line colour (D626, D627); the ends stay plain.
  if (e.label && at.label && paint.edgeLabel)
    edgeLabel(w, e.label, at.label, id, {
      fill: paint.edgeLabel.fill,
      stroke: paint.line,
      text: { fill: paint.edgeLabel.text },
      patch: (ctx.units ?? pxProfile).builder.labelPatch,
    });
  const ends: [MeasuredLabel | undefined, { x: number; y: number } | undefined][] = [
    [e.startLabel, at.startLabel],
    [e.endLabel, at.endLabel],
  ];
  if (!ends.some(([l, p]) => l && p)) return;
  w.open('g', {
    class: 'edgeTerminals',
    'data-id': id,
    fill: paint.text,
    'font-size': paint.terminalSize,
  });
  for (const [label, p] of ends) if (label && p) w.label(label, p.x, p.y);
  w.close();
}

/** A row's label, drawn from the box's top-left corner (`ClassRow` x/y). */
function drawRow(w: SvgWriter, row: ClassRow, attrs: Attrs): void {
  const label = row.label;
  const cy = row.y + label.height / 2;
  if (row.anchor === 'middle') {
    w.label(label, row.x, cy, attrs);
    return;
  }
  if (label.lines.length === 0) {
    w.leaf('text', attrs);
    return;
  }
  // Left-aligned: centred on its own width, so the writer's left mode starts it at `x`.
  w.label({ ...label, left: true }, row.x + label.width / 2, cy, attrs);
}

function drawClass(
  { w, layout, ctx, paint }: Scene,
  view: ClassBoxView,
  order: number,
  style: CheckedStyle
): void {
  const box = layout.nodes.get(view.layoutId);
  if (!box) return;
  const node = view.node;
  const slot = paint.slotOf(order);
  // A box the layout grew (TALA, D785) is drawn whole, the content centred in it.
  const frame = grownBox(view, box);
  const at = placed(box);
  w.open('g', {
    class: 'node' + cls(node.classes),
    'data-id': view.id,
    'data-ast': view.ast,
    'data-color-id': slot?.id,
    transform: translate(at.x + frame.dx, at.y + frame.dy),
    cursor: clickCursor(node.classes),
  });
  if (node.tooltip) textElement(w, 'title', node.tooltip);
  const warn = ctx.warn.bind(ctx);
  const href =
    node.link === undefined
      ? undefined
      : checkUrl(node.link, {
          securityLevel: ctx.securityLevel ?? 'strict',
          linkSchemes: ctx.linkSchemes,
          warn,
        });
  if (href) w.open('a', { href, target: checkLinkTarget(node.linkTarget, warn) });
  // The author's `style` / `classDef` still wins over the palette (spread after).
  const shape: Attrs = {
    fill: slot?.fill ?? paint.box.fill,
    stroke: slot?.stroke ?? paint.box.stroke,
    'stroke-width': paint.strokeWidth,
    ...style.shape,
  };
  w.outline('node', 'rect', {
    class: 'outer-path',
    x: -frame.dx,
    y: -frame.dy,
    width: frame.width,
    height: frame.height,
    filter: paint.shadow,
    ...shape,
  });
  // The dividers take the box's stroke: the gradient too, as v12 under `useGradient` (no
  // `neo-line`), lifted so the gradient paints.
  const lift = shape.stroke === paint.box.stroke ? paint.lift : 0;
  for (const y of view.dividers) {
    w.outline('divider', 'path', {
      class: 'divider',
      d: w
        .path()
        .moveTo(-frame.dx, y)
        .lineTo(frame.width - frame.dx, y + lift)
        .done(),
      fill: 'none',
      stroke: shape.stroke,
      'stroke-width': shape['stroke-width'],
      'stroke-dasharray': shape['stroke-dasharray'],
      opacity: shape.opacity,
      'stroke-opacity': shape['stroke-opacity'],
    });
  }
  const fill = style.shape.fill;
  const text: Attrs = {
    fill: fill ? ctx.theme.ink(fill) : undefined,
    ...style.text,
  };
  if (view.annotation) drawRow(w, view.annotation, { class: 'annotation', ...text });
  drawRow(w, view.name, { class: 'title', ...text });
  for (const c of view.compartments) {
    for (const row of c.rows) {
      drawRow(w, row, {
        class: c.kind === 'methods' ? 'member method' : 'member attribute',
        // The raw class id plus `#k`, as the box's `data-id` (`data-ast` escapes the name).
        'data-id':
          row.ast === undefined
            ? undefined
            : `${view.id}${row.ast.slice(row.ast.lastIndexOf('#'))}`,
        'data-ast': row.ast,
        ...text,
      });
    }
  }
  if (href) w.close();
  w.close();
}

function drawNote({ w, layout, paint }: Scene, view: NoteView): void {
  const box = layout.nodes.get(view.layoutId);
  if (!box) return;
  const note = paint.note!;
  const frame = grownBox(view, box);
  const at = placed(box);
  w.open('g', {
    class: 'node note',
    'data-id': view.id,
    'data-ast': view.ast,
    transform: translate(at.x + frame.dx, at.y + frame.dy),
  });
  w.outline('node', 'rect', {
    class: 'outer-path',
    x: -frame.dx,
    y: -frame.dy,
    width: frame.width,
    height: frame.height,
    fill: note.fill,
    stroke: note.stroke,
    'stroke-width': paint.strokeWidth,
    filter: paint.shadow,
  });
  // v12 drew note text left-aligned (`text-align: left`), the block centred in the box.
  w.label(
    view.label.lines.length > 1 ? { ...view.label, left: true } : view.label,
    view.width / 2,
    view.height / 2,
    { fill: note.text }
  );
  w.close();
}

function drawInterface({ w, layout, paint }: Scene, view: InterfaceView): void {
  const box = layout.nodes.get(view.layoutId);
  if (!box) return;
  // v12 drew the interface as a rect with `opacity: 0`: only its name shows.
  w.open('g', {
    class: 'node interface',
    'data-id': view.id,
    'data-ast': view.ast,
    transform: translate(box.x, box.y),
  });
  w.label(view.label, 0, 0, { fill: paint.text });
  w.close();
}
