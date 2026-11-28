// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction.go (d2 411e9ce52):
// `transactionBox` and the box tests every check of a transaction shares (the 500-unit broad
// phase of `transactionBoxesMayInteract` and the padded overlap test).

/** The broad phase's reach: boxes further apart than this are never tested. */
export const MAX_SAFE_DELTA = 500;

/** Go's `transactionBox`: a node's edges, `right = x + width`, `bottom = y + height`. */
export interface SweepBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The 500-unit broad phase: the boxes are near enough to need the exact test. */
export function boxesMayInteract(a: SweepBox, b: SweepBox): boolean {
  return !(
    a.left > b.right + MAX_SAFE_DELTA ||
    a.right + MAX_SAFE_DELTA < b.left ||
    a.top > b.bottom + MAX_SAFE_DELTA ||
    a.bottom + MAX_SAFE_DELTA < b.top
  );
}

/** The exact test of the checks: the boxes, with `delta` around `a`, overlap. */
export function overlapsWithGap(a: SweepBox, b: SweepBox, delta: number): boolean {
  return (
    a.left < b.right + delta &&
    a.right + delta > b.left &&
    a.top < b.bottom + delta &&
    a.bottom + delta > b.top
  );
}
