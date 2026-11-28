// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/edge_style.go (d2 411e9ce52).

/**
 * Go's `layoutgraph.Arrowhead`: a string that layout only compares. The adapter writes
 * `NO_ARROWHEAD` or `TRIANGLE_ARROWHEAD`; TALA's fixtures also hold the empty string.
 */
export type Arrowhead = string;

export const NO_ARROWHEAD: Arrowhead = 'none';
export const TRIANGLE_ARROWHEAD: Arrowhead = 'triangle';

/** The fields of Go's `layoutgraph.EdgeStyle`, in Go's order. */
export const EDGE_STYLE_KEYS = [
  'opacity',
  'stroke',
  'fill',
  'fillPattern',
  'strokeWidth',
  'strokeDash',
  'borderRadius',
  'shadow',
  'threeDee',
  'multiple',
  'font',
  'fontSize',
  'fontColor',
  'animated',
  'bold',
  'italic',
  'underline',
  'filled',
  'doubleBorder',
  'textTransform',
] as const;

/**
 * Go's `layoutgraph.EdgeStyle`: each field is the value of one style attribute (Go's
 * `*StyleScalar`), unset when the edge does not have it. Routing compares some of them; all of
 * them survive a clone.
 */
export type EdgeStyle = Partial<Record<(typeof EDGE_STYLE_KEYS)[number], string>>;

/** Go's `copyEdgeStyle` (clone.go). */
export function copyEdgeStyle(source: EdgeStyle): EdgeStyle {
  return { ...source };
}
