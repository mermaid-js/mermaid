// Draws a laid-out mindmap through the SvgWriter (DESIGN §7, spec #294 T4). The layout
// (`layoutMindmap`) measured and placed everything; this file only paints it: the edges under
// the nodes, as v12's `edgePaths` before `nodes`. Each node is one `g.mindmap-node` with
// `data-id` and `data-ast` (its AST id, R-PARSE-8) holding its outline, the rule under a plain
// node, the icon (its glyph or the reference as written) and the label; edges carry `data-id` only (`edge:<child>`, D289).
// v12's classes stay: `section-<n>` (`section-root section--1` for the root) and the author's
// `:::` classes on nodes, `edge section-edge-<n> edge-depth-<d>` on edges (`d` from the raw
// indent, GAPS #388). Coordinates are absolute; nothing has a transform.
import type { LayoutModelNode } from '@mermaid-js/core/layout';
import type { Attrs, SvgWriter } from '@mermaid-js/core/svg';
import { grownBox } from '@mermaid-js/shared/layout/grown';
import { cls, openSvgRoot } from '@mermaid-js/shared/svg/document';
import type { MindmapLayout } from '../layout/layout.ts';
import type { MindmapNodeView } from '../layout/prepare.ts';
import type { MindmapModel } from '../model.ts';
import { drawIcon, iconsNotRendered } from './assets.ts';
import type { MindmapRenderContext } from './context.ts';
import { drawEdge } from './edges.ts';
import { endsOnOutlines } from './ends.ts';
import { paints, type Paints } from './paint.ts';
import { nodeOutline } from './shapes.ts';

interface Scene {
  readonly w: SvgWriter;
  readonly model: MindmapModel;
  readonly layout: MindmapLayout;
  readonly ctx: MindmapRenderContext;
  readonly paint: Paints;
}

/** Writes the whole `<svg>` document for a laid-out mindmap. */
export function renderMindmap(
  model: MindmapModel,
  layout: MindmapLayout,
  ctx: MindmapRenderContext,
  w: SvgWriter
): void {
  // Every theme variable is read before the root, so its style declares them.
  const scene: Scene = {
    w,
    model,
    layout,
    ctx,
    paint: paints(
      ctx.theme,
      model.nodes.map((n) => n.section)
    ),
  };
  openRoot(scene);
  drawEdges(scene);
  drawNodes(scene);
  w.close();
}

/** The `<svg>` root. Mindmap has no title or description (v12's grammar has none). */
function openRoot({ w, layout, ctx }: Scene): void {
  const { theme, config } = ctx;
  const font = theme.font();
  const fontSize = theme.length('fontSize');
  openSvgRoot(w, ctx, {
    name: 'mindmap',
    viewBox: { width: layout.width, height: layout.height },
    maxWidth: config.mindmap?.useMaxWidth !== false,
    attrs: {
      'font-family': font,
      'font-size': fontSize,
    },
  });
}

/** A cloud or bang the layout grew, as drawn and as placed, by layout id; others are absent. */
function grownOutlines(
  layout: MindmapLayout
): Map<string, { view: MindmapNodeView; box: LayoutModelNode }> {
  const out = new Map<string, { view: MindmapNodeView; box: LayoutModelNode }>();
  for (const v of layout.mindmap.nodes) {
    const box = layout.nodes.get(v.id);
    const view = box && v.outline ? grown(v, box) : undefined;
    if (box && view && view !== v) out.set(v.id, { view, box });
  }
  return out;
}

function drawEdges({ w, model, layout, paint }: Scene): void {
  const { edges } = layout.mindmap;
  if (edges.length === 0) return;
  const clouds = grownOutlines(layout);
  w.open('g', { class: 'mindmap-edges' });
  for (const e of edges) {
    const placed = layout.edges.get(e.id);
    if (!placed || placed.points.length < 2) continue;
    const route =
      clouds.size === 0
        ? placed
        : endsOnOutlines(placed, clouds.get(e.source), clouds.get(e.target));
    const child = model.nodes[e.child]!;
    const section = child.section ?? 0;
    // v12 `edge-depth-<parent.level + 1>`: the raw indent, not the tree depth.
    const depth = model.nodes[child.parent!]!.level + 1;
    const { stroke, width } = paint.edge(section, depth);
    drawEdge(w, route, {
      class: `edge section-edge-${section} edge-depth-${depth}`,
      'data-id': e.id,
      stroke,
      'stroke-width': width,
    });
  }
  w.close();
}

/**
 * The view as drawn in its layout box: a node the layout grew (TALA, D785) is drawn at the box's
 * size, its frame, a cloud's or a bang's arcs and the frame's offset scaled to it. The label and
 * the icon keep their size, at the same distance from the frame's centre.
 */
function grown(v: MindmapNodeView, box: LayoutModelNode): MindmapNodeView {
  const size = grownBox({ width: v.width, height: v.height }, box);
  if (size.width === v.width && size.height === v.height) return v;
  const [sx, sy] = [size.width / v.width, size.height / v.height];
  // An arc is scaled along the axes only when it is not turned; else by the smaller factor.
  const turned = v.outline?.arcs.some((a) => a.rotation !== 0) ?? false;
  const [ax, ay] = turned ? [Math.min(sx, sy), Math.min(sx, sy)] : [sx, sy];
  return {
    ...v,
    width: size.width,
    height: size.height,
    frame: {
      dx: v.frame.dx * sx,
      dy: v.frame.dy * sy,
      width: v.frame.width * sx,
      height: v.frame.height * sy,
    },
    ...(v.outline && {
      outline: {
        start: { x: v.outline.start.x * ax, y: v.outline.start.y * ay },
        arcs: v.outline.arcs.map((a) => ({
          ...a,
          rx: a.rx * ax,
          ry: a.ry * ay,
          x: a.x * ax,
          y: a.y * ay,
        })),
      },
    }),
  };
}

function drawNodes(scene: Scene): void {
  const { w, layout } = scene;
  const asWritten: string[] = [];
  w.open('g', { class: 'mindmap-nodes' });
  for (const v of layout.mindmap.nodes) {
    const at = layout.nodes.get(v.id);
    if (!at) continue;
    const view = grown(v, at);
    const shown = drawNode(scene, view, at.x + view.frame.dx, at.y + view.frame.dy);
    if (shown !== undefined) asWritten.push(shown);
  }
  w.close();
  if (asWritten.length > 0) iconsNotRendered(scene.ctx, asWritten);
}

/**
 * One node, its frame centred at (`x`, `y`); its icon reference when that is shown as written
 * and no extension warned about it.
 */
function drawNode(scene: Scene, v: MindmapNodeView, x: number, y: number): string | undefined {
  const { w, model, paint, ctx } = scene;
  const node = model.nodes[v.index]!;
  const n = node.section ?? -1;
  const p = paint.node(node.section);
  w.open('g', {
    class: `mindmap-node ${node.section === undefined ? 'section-root ' : ''}section-${n}${cls(node.classes)}`,
    'data-id': v.id,
    'data-ast': node.ast,
  });
  const outline: Attrs = {
    class: `node-bkg node-${v.shape}`,
    fill: p.fill,
    stroke: p.stroke,
    'stroke-width': p.strokeWidth,
    filter: p.filter,
  };
  nodeOutline(w, v, x, y, outline, paint);
  if (v.shape === 'default' && p.rule) {
    const bottom = y + v.frame.height / 2;
    w.outline('divider', 'line', {
      class: `node-line-${n}`,
      x1: x - v.frame.width / 2,
      y1: bottom,
      x2: x + v.frame.width / 2,
      y2: bottom,
      stroke: p.rule,
      'stroke-width': p.ruleWidth,
    });
  }
  let asWritten: string | undefined;
  if (v.icon && node.icon) {
    const at = { x: x + v.icon.at.x, y: y + v.icon.at.y };
    if (drawIcon(w, ctx, node.icon.text, v.icon, at, p.text)) asWritten = node.icon.text;
  }
  w.label(v.label, x + v.labelAt.x, y + v.labelAt.y, {
    class: 'mindmap-node-label',
    fill: p.text,
    'font-weight': p.fontWeight,
  });
  w.close();
  return asWritten;
}
