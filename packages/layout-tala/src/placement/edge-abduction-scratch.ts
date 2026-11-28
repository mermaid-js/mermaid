// Ported from d2 d2layouts/d2talalayout/internal/placement/edge_abduction_scratch.go (d2
// 411e9ce52): the "used" flags of `adjacents`. Go keeps them in a pool; the port allocates them
// (no module state).

/** Go's `edgeAbductionBoolScratch`. */
export interface EdgeAbductionBoolScratch {
  values: boolean[];
}

/** Go's `borrowEdgeAbductionBools`: `length` flags, all false. */
export function borrowEdgeAbductionBools(length: number): EdgeAbductionBoolScratch {
  return { values: new Array<boolean>(length).fill(false) };
}

/** Go's `returnEdgeAbductionBools`: nothing to give back without a pool. */
export function returnEdgeAbductionBools(scratch: EdgeAbductionBoolScratch): void {
  scratch.values = [];
}
