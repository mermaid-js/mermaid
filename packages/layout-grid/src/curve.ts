/**
 * How `grid` asks its edges to be drawn (D878): `grid.curve` and `grid.edgeCornerRadius`, with
 * v12's defaults (`rounded`, 5), set on every edge of the model. A renderer draws a model edge's
 * `curve` and `radius` over its own, so the code that reads them stays in this lazy chunk and not
 * on every page. v12's grid set them on each edge after routing (develop a9d92c6abe,
 * `routerSession.ts`), so they beat an edge's own curve and the diagram type's.
 *
 * The names are those of the shared route drawing (`curveKind`), which the other engines'
 * edges are drawn with: a second list here keeps it out of the page's closure (D878).
 */
import type { EdgeCurve, LayoutModel } from '@mermaid-js/core/layout';
import type { PlacementWarn } from './placements.ts';

// The d3 curve names of v12's `curve` enum with no step: drawn as S-curves.
const CURVED: ReadonlySet<unknown> = new Set([
  'basis',
  'bumpX',
  'bumpY',
  'cardinal',
  'catmullRom',
  'monotoneX',
  'monotoneY',
  'natural',
]);
const KEPT: ReadonlySet<unknown> = new Set([
  'linear',
  'rounded',
  'step',
  'stepBefore',
  'stepAfter',
]);

/** v12's `grid.curve` and `grid.edgeCornerRadius` defaults. */
const CURVE: EdgeCurve = 'rounded';
const RADIUS = 5;

/**
 * The curve `grid.curve` names, `rounded` when it is unset. Any other value draws `rounded` and
 * warns `CURVE_UNKNOWN`, as an unknown `curve` does for every other engine (D602, D681); v12's grid
 * fell back without a word.
 */
function gridCurve(value: unknown, warn?: PlacementWarn): EdgeCurve {
  if (value === undefined) return CURVE;
  if (CURVED.has(value)) return 'curved';
  if (KEPT.has(value)) return value as EdgeCurve;
  warn?.({
    code: 'CURVE_UNKNOWN',
    message: `Unknown curve "${typeof value === 'string' ? value : JSON.stringify(value)}" in grid.curve: edges are drawn with the default curve (curve: ${CURVE})`,
  });
  return CURVE;
}

/** `grid.edgeCornerRadius`: a finite length of at least 0, else v12's 5. */
const gridRadius = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : RADIUS;

/** Sets the curve and the corner radius the `grid` section asks for on every edge of `model`. */
export function drawWith(model: LayoutModel, section: unknown, warn?: PlacementWarn): LayoutModel {
  const s = (typeof section === 'object' && section !== null ? section : {}) as Record<
    string,
    unknown
  >;
  const curve = gridCurve(s.curve, warn);
  const radius = gridRadius(s.edgeCornerRadius);
  for (const edge of model.edges.values()) {
    edge.curve = curve;
    edge.radius = radius;
  }
  return model;
}
