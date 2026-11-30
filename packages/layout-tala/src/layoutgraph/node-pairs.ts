// Mermaid's own code, under the MIT License: see the NOTICE file.

// Go's `seen := make(map[[2]*layoutgraph.Node]struct{})` (placement/container_orientation.go's
// `interiorFlow`, the root package's `measureDirectionAgreement`): a set of ordered node pairs,
// used to count each distinct directed adjacency once.

import type { Node } from './node.ts';

/** A set of ordered pairs of nodes. */
export class NodePairs {
  private readonly targets = new Map<Node, Set<Node>>();

  /** Adds the pair; `false` when it was there already. */
  add(from: Node, to: Node): boolean {
    let seen = this.targets.get(from);
    if (seen === undefined) {
      seen = new Set();
      this.targets.set(from, seen);
    }
    if (seen.has(to)) return false;
    seen.add(to);
    return true;
  }
}
