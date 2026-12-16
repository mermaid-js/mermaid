/**
 * Block's shape drawers: each draws a block's laid-out `Outline` (`outline.ts`) in the block's
 * own frame, about its centre, so what is drawn is exactly what edges were clipped at. The
 * leaves' paths and inner lines are the shared shapes' (`@mermaid-js/shared/shapes/*`); the
 * composite and the block arrow are block's own. {@link drawShape} is the one table from a
 * block's shape to its drawer.
 *
 * Leaves go through `w.outline` (D301, D302, D447): the outline as `node`, the subroutine's
 * frame lines, the cylinder's rim and the double circle's inner ring as `divider`, so the
 * hand-drawn extension sketches them as v12 did. The composite and the block arrow are plain
 * leaves (v12 never sketched them).
 */
import type { Attrs, SvgWriter } from '@mermaid-js/core/svg';
import {
  cylinderPath,
  cylinderRim,
  drawPoly,
  frameLines,
  ring,
  type Barrel,
} from '@mermaid-js/shared/shapes/kit';
import type { BlockShape } from '../layout/types.ts';
import type { Outline, Point } from './outline.ts';

/** The leaf's main outline, v12's `label-container` (its `g.label` is its sibling). */
const CONTAINER = 'label-container';
/** The block arrow's: v12's, and its own, so it is told from a leaf's polygon. */
const BLOCK_ARROW = 'label-container block-arrow';
/** v12 `composite.ts`'s classes. */
const COMPOSITE = 'basic cluster composite label-container';

/** Inner-line attrs derived only for shapes that draw inner lines (`fr-rect`, `dbl-circ`). */
const lineOf = (outline: Attrs): Attrs => ({
  stroke: outline.stroke,
  'stroke-width': outline['stroke-width'],
});

/** Points as the flat `[x0, y0, x1, y1, …]` a `points` attribute takes. */
function flat(points: readonly Point[]): number[] {
  const len = points.length;
  const out = new Array<number>(len * 2);
  for (let i = 0; i < len; i++) {
    const p = points[i]!;
    out[i * 2] = p.x;
    out[i * 2 + 1] = p.y;
  }
  return out;
}

/** The cylinder's body between its caps, the caps no deeper than half its height. */
function barrelOf(o: Extract<Outline, { kind: 'cylinder' }>): Barrel {
  const rx = o.width / 2;
  const ry = Math.min(o.ry, o.height / 2);
  return { left: -rx, right: rx, top: -o.height / 2 + ry, bottom: o.height / 2 - ry, rx, ry };
}

function emitPolygon(
  w: SvgWriter,
  o: Extract<Outline, { kind: 'polygon' }>,
  cls: string,
  outline: Attrs,
  sketched: boolean
): void {
  if (sketched && o.r && o.r > 0) {
    drawPoly(w, 'node', flat(o.points), o.r, { class: cls, ...outline });
    return;
  }
  const attrs: Attrs = { class: cls, points: flat(o.points), ...outline };
  if (sketched) w.outline('node', 'polygon', attrs);
  else w.leaf('polygon', attrs);
}

/** Emits an outline directly as its SVG element, either sketched (`w.outline`) or plain (`w.leaf`). */
function emitOutline(
  w: SvgWriter,
  o: Outline,
  cls: string,
  outline: Attrs,
  sketched: boolean
): void {
  switch (o.kind) {
    case 'rect': {
      const attrs: Attrs = {
        class: cls,
        x: -o.width / 2,
        y: -o.height / 2,
        width: o.width,
        height: o.height,
        rx: o.rx > 0 ? o.rx : undefined,
        ...outline,
      };
      if (sketched) w.outline('node', 'rect', attrs);
      else w.leaf('rect', attrs);
      return;
    }
    case 'polygon':
      emitPolygon(w, o, cls, outline, sketched);
      return;
    case 'ellipse': {
      const attrs: Attrs = { class: cls, r: o.rx, ...outline };
      if (sketched) w.outline('node', 'circle', attrs);
      else w.leaf('circle', attrs);
      return;
    }
    case 'cylinder': {
      const attrs: Attrs = { class: cls, d: cylinderPath(w, barrelOf(o)), ...outline };
      if (sketched) w.outline('node', 'path', attrs);
      else w.leaf('path', attrs);
    }
  }
}

/** The cylinder: its body, then the front of the top cap as a rim, sharing one `barrelOf(o)`. */
function drawCylinder(w: SvgWriter, o: Outline, outline: Attrs): void {
  if (o.kind !== 'cylinder') {
    emitOutline(w, o, CONTAINER, outline, true);
    return;
  }
  const barrel = barrelOf(o);
  w.outline('node', 'path', { class: CONTAINER, d: cylinderPath(w, barrel), ...outline });
  w.outline('divider', 'path', {
    d: cylinderRim(w, barrel),
    stroke: outline.stroke,
    'stroke-width': outline['stroke-width'],
    fill: 'none',
  });
}

/** Draws a block's shape from its laid-out outline. */
export function drawShape(
  w: SvgWriter,
  shape: Exclude<BlockShape, 'space'>,
  o: Outline,
  outline: Attrs,
  ringGap: number
): void {
  // v12 `composite.ts` and `blockArrow.ts`, plain (D447).
  if (shape === 'composite') {
    emitOutline(w, o, COMPOSITE, outline, false);
    return;
  }
  if (shape === 'block-arrow') {
    emitOutline(w, o, BLOCK_ARROW, outline, false);
    return;
  }
  if (shape === 'cyl') {
    drawCylinder(w, o, outline);
    return;
  }
  emitOutline(w, o, CONTAINER, outline, true);
  if (shape === 'fr-rect' && o.kind === 'rect') {
    frameLines(w, o.width, o.height, lineOf(outline));
  } else if (shape === 'dbl-circ' && o.kind === 'ellipse') {
    ring(w, Math.max(0, o.rx - ringGap), lineOf(outline));
  }
}
