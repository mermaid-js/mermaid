// This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy
// of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/.
// Ported from TALA (d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_image.go),
// Copyright 2022 Terrastruct Inc.

// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/geometry_image.go (d2 411e9ce52):
// `GeometryImage` with `recorded`, `record`, `Capture`, `lookup`, `Equal` and
// `clusterImagesCover`. Go keeps a slot hint on each node (`imageSlot`); the port keeps a map.
// Go compares the bits of each value: `Object.is` is the same test (it tells -0 from 0 and
// takes a NaN as equal to a NaN; JavaScript keeps no NaN payload).

import type { Orientation } from '../geo/orientation.ts';
import type { Point } from '../geo/point.ts';
import type { Cluster, ClusterArrangement } from './cluster.ts';
import type { Graph } from './graph.ts';
import type { Node } from './node.ts';
import type { Tree } from './tree.ts';

/** Go's `geometryImageEntry`. */
interface GeometryImageEntry {
  node: Node;
  topLeft: Point | undefined;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Go's `clusterImageEntry`. */
interface ClusterImageEntry {
  cluster: Cluster;
  arrangement: ClusterArrangement;
  desired: ClusterArrangement;
  padding: number;
}

function sameEntry(a: GeometryImageEntry, b: GeometryImageEntry): boolean {
  return (
    a.node === b.node &&
    a.topLeft === b.topLeft &&
    Object.is(a.x, b.x) &&
    Object.is(a.y, b.y) &&
    Object.is(a.width, b.width) &&
    Object.is(a.height, b.height)
  );
}

function sameCluster(a: ClusterImageEntry, b: ClusterImageEntry): boolean {
  return (
    a.cluster === b.cluster &&
    a.arrangement === b.arrangement &&
    a.desired === b.desired &&
    Object.is(a.padding, b.padding)
  );
}

/**
 * Go's `GeometryImage`: what a geometry transaction snapshots and restores, for an exact
 * before-and-after comparison: the box (and top-left object) of every tracked node, the
 * clusters' arrangements and paddings, the trees' orientations and the graph's node order.
 */
export class GeometryImage {
  private order: Node[] = [];
  private entries: GeometryImageEntry[] = [];
  private index = new Map<Node, number>();
  private clusters: ClusterImageEntry[] = [];
  private trees: Map<Tree, Orientation> | undefined;

  /** Go's `record`: `root` and its container descendants, depth first. */
  private record(root: Node | undefined, g: Graph): void {
    const stack: (Node | undefined)[] = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (node === undefined || this.index.has(node)) continue;
      const topLeft = node.topLeft;
      this.index.set(node, this.entries.length);
      this.entries.push({
        node,
        topLeft,
        x: topLeft === undefined ? 0 : topLeft.x,
        y: topLeft === undefined ? 0 : topLeft.y,
        width: node.width,
        height: node.height,
      });
      stack.push(...(g.containers.get(node) ?? []));
    }
  }

  /** Go's `Capture`: records `g`'s geometry now. */
  capture(g: Graph): void {
    this.order = [...g.nodes];
    this.entries = [];
    this.index = new Map();
    this.clusters = [];
    this.trees?.clear();
    for (const node of g.nodes) this.record(node, g);
    for (const [container, children] of g.containers) {
      this.record(container, g);
      for (const child of children) this.record(child, g);
    }
    for (const cluster of g.clusters.values()) {
      this.clusters.push({
        cluster,
        arrangement: cluster.arrangement,
        desired: cluster.desiredArrangement,
        padding: cluster.padding,
      });
      this.record(cluster.vessel, g);
      this.record(cluster.container, g);
      for (const node of cluster.nodes) this.record(node, g);
    }
    for (const sequence of g.sequences.values()) {
      this.record(sequence.vessel, g);
      this.record(sequence.container, g);
      for (const node of sequence.nodes) this.record(node, g);
    }
    for (const tree of g.nodeToTree.values()) {
      this.trees ??= new Map();
      this.trees.set(tree, tree.orientation);
    }
  }

  /** Go's `lookup`. */
  private lookup(node: Node): GeometryImageEntry | undefined {
    const slot = this.index.get(node);
    return slot === undefined ? undefined : this.entries[slot];
  }

  /**
   * Go's `Equal`: the same node order, the same nodes with identical geometry and top-left
   * objects, the same clusters and the same tree orientations.
   */
  equal(other: GeometryImage): boolean {
    if (
      this.order.length !== other.order.length ||
      this.entries.length !== other.entries.length ||
      (this.trees?.size ?? 0) !== (other.trees?.size ?? 0)
    ) {
      return false;
    }
    if (this.order.some((node, i) => other.order[i] !== node)) return false;
    for (const entry of this.entries) {
      const otherEntry = other.lookup(entry.node);
      if (otherEntry === undefined || !sameEntry(otherEntry, entry)) return false;
    }
    if (
      !clusterImagesCover(this.clusters, other.clusters) ||
      !clusterImagesCover(other.clusters, this.clusters)
    ) {
      return false;
    }
    for (const [tree, orientation] of this.trees ?? []) {
      if (other.trees?.get(tree) !== orientation) return false;
    }
    return true;
  }
}

/** Go's `clusterImagesCover`: every cluster of `entries` is in `others` with equal values. */
function clusterImagesCover(
  entries: readonly ClusterImageEntry[],
  others: readonly ClusterImageEntry[]
): boolean {
  for (const entry of entries) {
    const other = others.find((o) => o.cluster === entry.cluster);
    if (other === undefined || !sameCluster(other, entry)) return false;
  }
  return true;
}
