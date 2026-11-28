// Ported from d2 d2layouts/d2talalayout/internal/packing/guard.go (d2 411e9ce52):
// `binPackOrderedNears`, which `CombineSubgraphs` calls. The rest of the file comes with #1473.

import { InvariantError } from '../invariant/errors.ts';
import { sortNodesById } from '../layoutgraph/node.ts';
import type { Node } from '../layoutgraph/node.ts';
import { MAX_ENGINE_NODES } from '../limits/work.ts';
import type { WorkGuard } from '../limits/work.ts';

/**
 * Go's `binPackOrderedNears`: the node's nears by id, with the sort's comparisons charged
 * first so that every bin packing helper uses the same stage budget.
 */
export function binPackOrderedNears(node: Node | undefined, guard: WorkGuard): Node[] {
  if (node === undefined) throw new InvariantError('BinPack cannot order nears for a nil node');
  if (node.nears.size > MAX_ENGINE_NODES) {
    throw new InvariantError('BinPack node near count exceeds node limit');
  }
  const nears: Node[] = [];
  for (const near of node.nears) {
    guard.step();
    nears.push(near);
  }
  for (let width = nears.length; width > 1; width = Math.trunc((width + 1) / 2)) {
    nears.forEach(() => guard.step());
  }
  sortNodesById(nears);
  return nears;
}
