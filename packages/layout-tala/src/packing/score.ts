// Ported from d2 d2layouts/d2talalayout/internal/packing/score.go (d2 411e9ce52): `captionTile`.
// The rest of the file comes with #1473.

import { isContainerNode } from '../layoutgraph/node-geometry.ts';
import type { Node } from '../layoutgraph/node.ts';
import { isRectangular } from '../shape/fit.ts';

/**
 * Go's `captionTile`: a lone rectangular tile whose fixed caption moves with it, also when it
 * carries an icon or moves beside a near peer in the same rigid component.
 */
export function captionTile(n: Node): boolean {
  return (
    !isContainerNode(n) &&
    n.edges.length === 0 &&
    n.hierarchy === undefined &&
    n.cluster === undefined &&
    n.sequence === undefined &&
    !n.isInvisible &&
    !n.is3D &&
    !n.isMultiple &&
    isRectangular(n.shape)
  );
}
