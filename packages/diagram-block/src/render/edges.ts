/**
 * The edges and their labels (spec #521 T4): v12's `insertEdges`, drawn after every block. An
 * edge is one `path.flowchart-link` with v12's `edge-thickness-*` and `edge-pattern-*` classes,
 * stopped short of the outlines for its arrowheads, which follow it inline. Edges are plain
 * leaves: v12 never sketched them (D447).
 */
import { pxProfile } from '@mermaid-js/core/layout/runtime';
import { marker, markerTrim, type LineEnd } from '@mermaid-js/shared/svg/arrowheads';
import { edgeLabel } from '@mermaid-js/shared/svg/graph';
import type { PathData, SvgWriter } from '@mermaid-js/core/svg';
import type { BlockEdgeLayout, PlacedLabel } from '../layout/types.ts';
import type { BlockArrowType } from '../model.ts';
import type { Point } from '../shapes/outline.ts';
import { BLOCK_RENDER } from './metrics.ts';
import type { EdgePaint } from './paint.ts';

const DEFAULT_EDGE_CLASS = 'edge-thickness-normal edge-pattern-solid flowchart-link';

const hasMarker = (type: BlockArrowType): boolean =>
  type === 'arrow_point' || type === 'arrow_circle' || type === 'arrow_cross';

/** The unit vector from `a` to `b`; straight down where they coincide. */
function unit(a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  return len > 0 ? { x: dx / len, y: dy / len } : { x: 0, y: 1 };
}

/** The path, trimmed for its heads, and where each drawn head goes. */
interface Drawn {
  readonly d: PathData;
  readonly start: LineEnd | undefined;
  readonly end: LineEnd | undefined;
}

/**
 * A `line` edge (`[start, middle, end]`, all on one segment) as one straight segment; a `loop`
 * (`[start, c1, c2, end]`) as its cubic. Each end is trimmed back along its tangent by its head's
 * trim, a loop's control points with it, so the curve keeps its shape; a segment too short for
 * both trims shares what it has.
 */
function edgePath(
  w: SvgWriter,
  e: BlockEdgeLayout,
  trimStart: number,
  trimEnd: number,
  needStart: boolean,
  needEnd: boolean
): Drawn {
  const p = e.points;
  const s = p[0]!;
  const t = p[p.length - 1]!;
  if (e.kind === 'loop' && p.length === 4) {
    const p1 = p[1]!;
    const p2 = p[2]!;
    const u1 = unit(s, p1);
    const u2 = unit(p2, t);
    const d = w
      .path()
      .moveTo(s.x + u1.x * trimStart, s.y + u1.y * trimStart)
      .curveTo(
        p1.x + u1.x * trimStart,
        p1.y + u1.y * trimStart,
        p2.x + u2.x * -trimEnd,
        p2.y + u2.y * -trimEnd,
        t.x + u2.x * -trimEnd,
        t.y + u2.y * -trimEnd
      )
      .done();
    return {
      d,
      start: needStart ? { x: s.x, y: s.y, dx: -u1.x, dy: -u1.y } : undefined,
      end: needEnd ? { x: t.x, y: t.y, dx: u2.x, dy: u2.y } : undefined,
    };
  }
  const dx = t.x - s.x;
  const dy = t.y - s.y;
  const len = Math.hypot(dx, dy);
  const ux = len > 0 ? dx / len : 0;
  const uy = len > 0 ? dy / len : 1;
  const trimTotal = trimStart + trimEnd;
  const k = trimTotal > len ? len / trimTotal : 1;
  const d = w
    .path()
    .moveTo(s.x + ux * (trimStart * k), s.y + uy * (trimStart * k))
    .lineTo(t.x + ux * (-trimEnd * k), t.y + uy * (-trimEnd * k))
    .done();
  return {
    d,
    start: needStart ? { x: s.x, y: s.y, dx: -ux, dy: -uy } : undefined,
    end: needEnd ? { x: t.x, y: t.y, dx: ux, dy: uy } : undefined,
  };
}

/** v12's classes: thickness, pattern, then `flowchart-link`. */
const edgeClass = (e: BlockEdgeLayout): string =>
  e.thickness === 'normal' && e.pattern === 'solid'
    ? DEFAULT_EDGE_CLASS
    : `edge-thickness-${e.thickness} edge-pattern-${e.pattern} flowchart-link`;

/** One edge: its path (`data-id`, `data-ast`), then its arrowheads. */
export function drawEdge(w: SvgWriter, edge: EdgePaint, e: BlockEdgeLayout): void {
  const { heads } = edge;
  const needStart = hasMarker(e.arrowTypeStart);
  const needEnd = hasMarker(e.arrowTypeEnd);
  const path = edgePath(
    w,
    e,
    needStart ? markerTrim(e.arrowTypeStart, heads) : 0,
    needEnd ? markerTrim(e.arrowTypeEnd, heads) : 0,
    needStart,
    needEnd
  );
  const dotted = e.pattern === 'dotted';
  // Plain in every look (D447), and where line hops find it (D537, #655).
  w.plainEdge({
    class: edgeClass(e),
    'data-id': e.id,
    'data-ast': e.ast,
    d: path.d,
    fill: 'none',
    stroke: edge.line,
    'stroke-width': e.thickness === 'thick' ? edge.thickWidth : edge.width,
    'stroke-dasharray': dotted ? BLOCK_RENDER.dottedEdge : undefined,
    // Flowchart v13's caps (one family): round, but butt on dotted edges, whose 2 px dashes
    // round caps would close.
    'stroke-linecap': dotted ? 'butt' : 'round',
  });
  if (path.start) marker(w, e.arrowTypeStart, path.start, edge.head, heads);
  if (path.end) marker(w, e.arrowTypeEnd, path.end, edge.head, heads);
}

/**
 * An edge's label as the shared tag (D626–D628), centred in the room the layout gave it: the
 * text plus the px profile's `labelPatch` (D629). Block has no edge style, so the border takes
 * the line colour every edge is drawn in.
 */
export function drawEdgeLabel(
  w: SvgWriter,
  edge: EdgePaint,
  e: BlockEdgeLayout,
  label: PlacedLabel
): void {
  const at = { x: label.x + label.width / 2, y: label.y + label.height / 2 };
  edgeLabel(w, label.text, at, e.id, {
    fill: edge.labelFill!,
    stroke: edge.line,
    text: edge.labelText!,
    patch: pxProfile.builder.labelPatch,
  });
}
