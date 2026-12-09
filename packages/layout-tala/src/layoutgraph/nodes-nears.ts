// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/hierarchy_access.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/hierarchy_access.go
// (d2 411e9ce52): `Nodes.DetachPlacementNears`.

import { GoPanic } from '../go-runtime/panic.ts';
import { MAX_ENGINE_WORK_UNITS, WorkGuard } from '../limits/work.ts';
import { owningContainer } from './node.ts';
import type { Node } from './node.ts';

/**
 * Go's `Nodes.DetachPlacementNears`: takes out the near hints between nodes of different
 * hierarchies or containers (members of a vessel included, as the optimizer reads theirs), so
 * one placement scope's search does not see another's. The returned function puts them back,
 * also on an error path. Go's own guard of `MaxEngineWorkUnits`, one unit per node and one per
 * hint.
 *
 * A JavaScript set keeps insertion order where Go's map has none: a restored hint goes to the
 * end of its node's `nears`. TALA reads nears in id order (`orderedNears`) where order counts.
 */
export function detachPlacementNears(nodes: readonly Node[]): () => void {
  const guard = new WorkGuard(
    'DetachPlacementNears',
    MAX_ENGINE_WORK_UNITS,
    nodes[0]?.graph?.renderBudget
  );
  let detached: { node: Node; near: Node }[] = [];
  const collect = (node: Node): void => {
    guard.step();
    for (const near of node.nears) {
      guard.step();
      if (node.hierarchy !== near.hierarchy || owningContainer(node) !== owningContainer(near)) {
        detached.push({ node, near });
      }
    }
  };
  for (const node of nodes) {
    collect(node);
    // The optimizer also gathers near hints from the members of a vessel.
    const graph = node.graph;
    if (graph === undefined) throw new GoPanic(`TALA node ${String(node.id)} has no graph`);
    const members = graph.clusters.get(node)?.nodes ?? graph.sequences.get(node)?.nodes ?? [];
    for (const member of members) collect(member);
  }
  for (const h of detached) h.node.nears.delete(h.near);
  return () => {
    for (const h of detached) h.node.nears.add(h.near);
    detached = [];
  };
}
