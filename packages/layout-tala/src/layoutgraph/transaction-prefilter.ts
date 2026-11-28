// Ported from d2 d2layouts/d2talalayout/internal/layoutgraph/transaction_prefilter.go
// (d2 411e9ce52): `PlacementRejected`, `prefilterAncestors` and `ownsTopLeft`. Go's scratch
// (`placementPrefilter`, kept on the graph) is made for each call.

import type { Point } from '../geo/point.ts';
import { MAX_ENGINE_TREE_DEPTH } from '../limits/work.ts';
import { deltaToCounted } from './node-overlap.ts';
import type { Node } from './node.ts';
import { hasOriginalNodeOrder } from './transaction-state.ts';
import type { Transaction } from './transaction.ts';

const MAX_SAFE_DELTA = 500;

function finiteBox(x: number, y: number, width: number, height: number): boolean {
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    Number.isFinite(x + width) &&
    Number.isFinite(y + height) &&
    width >= 0 &&
    height >= 0
  );
}

/**
 * Go's `prefilterAncestors`: the ancestors of `node` as the commit's ancestor walk finds them,
 * or `undefined` where that walk would fail (a cycle) or is longer than a valid graph's.
 */
function prefilterAncestors(node: Node): Node[] | undefined {
  const ancestors: Node[] = [];
  let current: Node | undefined = node;
  for (;;) {
    if (current.container !== undefined) current = current.container;
    else if (current.cluster !== undefined) current = current.cluster.vessel;
    else if (current.sequence !== undefined) current = current.sequence.vessel;
    else return ancestors;
    if (
      current === node ||
      ancestors.includes(current) ||
      ancestors.length >= MAX_ENGINE_TREE_DEPTH
    ) {
      return undefined;
    }
    ancestors.push(current);
  }
}

/** Go's `ownsTopLeft`: no other recorded node shares `node`'s top-left point. */
function ownsTopLeft(t: Transaction, node: Node): boolean {
  const point = node.topLeft;
  return t.priorGraphState.slots.entries.every((e) => e.node === node || e.node.topLeft !== point);
}

/** The movers of the trial, in node-list order, with their index in the trial. */
function trialMovers(t: Transaction, moving: readonly Node[]): Map<Node, number> | undefined {
  const slots = t.priorGraphState.slots;
  const trialIndex = new Map<Node, number>();
  for (const [k, node] of moving.entries()) {
    // A node outside the snapshot, or one listed twice, is not predicted.
    if (slots.slotOf(node) < 0 || trialIndex.has(node)) return undefined;
    trialIndex.set(node, k);
  }
  const movers = new Map<Node, number>();
  for (const node of t.graph.nodes) {
    const k = trialIndex.get(node);
    if (k !== undefined) movers.set(node, k);
  }
  return movers;
}

/** The mover's new box when it is a changed leaf with a finite box, else `undefined`. */
function moverBox(t: Transaction, n: Node, at: Point): Point | undefined {
  if (
    n.topLeft === undefined ||
    n.cluster !== undefined ||
    n.sequence !== undefined ||
    n.isContainer ||
    n.isClusterVessel ||
    (t.graph.containers.get(n)?.length ?? 0) !== 0
  ) {
    return undefined;
  }
  if (!finiteBox(at.x, at.y, n.width, n.height)) return undefined;
  const prior = t.priorGraphState.slots.lookup(n);
  if (
    prior?.topLeft !== undefined &&
    at.x === prior.x &&
    at.y === prior.y &&
    n.width === prior.width &&
    n.height === prior.height
  ) {
    return undefined;
  }
  return at;
}

interface MoverContext {
  readonly movers: ReadonlyMap<Node, number>;
  readonly reuseIndex: boolean;
}

/** A mover that the commit checks: its new top-left, ancestors and existing near pairs. */
interface Mover {
  readonly n: Node;
  readonly at: Point;
  readonly ancestors: readonly Node[];
  readonly near: readonly number[];
}

/** The candidate `o` is one the commit checks against the mover and does not except. */
function checked(t: Transaction, mover: Mover, o: Node, j: number, c: MoverContext): boolean {
  if (o === mover.n || c.movers.has(o)) return false;
  if (
    t.options.affectContainers &&
    (o.isContainer || (t.graph.containers.get(o)?.length ?? 0) !== 0)
  ) {
    return false;
  }
  if (mover.ancestors.includes(o)) return false;
  if (c.reuseIndex && (j >= t.indexOrder.length || t.indexOrder[j] !== o)) return false;
  if (mover.near.length === 0) return true;
  const index = t.priorGraphState.existingOverlaps?.indexOf(o) ?? -1;
  return index < 0 || !mover.near.includes(index);
}

/** Whether the commit's overlap check of the mover reports the node `o` at position `j`. */
function reports(t: Transaction, mover: Mover, o: Node, j: number, c: MoverContext): boolean {
  const { n, at } = mover;
  const ot = o.topLeft;
  if (ot === undefined || !finiteBox(ot.x, ot.y, o.width, o.height)) return false;
  const oRight = ot.x + o.width;
  const oBottom = ot.y + o.height;
  const right = at.x + n.width;
  const bottom = at.y + n.height;
  if (
    at.x > oRight + MAX_SAFE_DELTA ||
    right + MAX_SAFE_DELTA < ot.x ||
    at.y > oBottom + MAX_SAFE_DELTA ||
    bottom + MAX_SAFE_DELTA < ot.y
  ) {
    return false;
  }
  if (!checked(t, mover, o, j, c)) return false;
  const { delta } = deltaToCounted(n, o, { x: at.x, y: at.y });
  if (
    at.x < oRight + delta &&
    right + delta > ot.x &&
    at.y < oBottom + delta &&
    bottom + delta > ot.y
  ) {
    return ownsTopLeft(t, n) && ownsTopLeft(t, o);
  }
  return false;
}

/**
 * Go's `(*Transaction).PlacementRejected`: whether a commit is certain to reject a trial whose
 * operations only move each `moving[k]` so that its top-left becomes `topLefts[k]`, in place,
 * with nothing else moving, resized or restructured. `false` means "commit to find out".
 * It changes nothing. See the Go comment for the conditions under which it answers `true`.
 */
export function placementRejected(
  t: Transaction,
  moving: readonly Node[],
  topLefts: readonly Point[]
): boolean {
  const state = t.priorGraphState;
  const graph = t.graph;
  if (moving.length === 0 || moving.length !== topLefts.length) return false;
  if (state.captureTopology || state.existingOverlaps === undefined) return false;
  if (graph.clusters.size !== 0 || graph.sequences.size !== 0) return false;
  const movers = trialMovers(t, moving);
  if (movers === undefined || movers.size === 0) return false;
  const context: MoverContext = {
    movers,
    // The next sparse commit reuses the exception index when it is ready and the node list has
    // the rollback point's order; otherwise it rebuilds the index from the list.
    reuseIndex: t.indexOrderReady && hasOriginalNodeOrder(state, graph),
  };
  const set = state.existingOverlaps;
  for (const [n, k] of movers) {
    const at = moverBox(t, n, topLefts[k] as Point);
    if (at === undefined) continue;
    const ancestors = prefilterAncestors(n);
    if (ancestors === undefined) return false;
    const index = set.indexOf(n);
    const near = index >= 0 ? (set.near[index] ?? []) : [];
    const mover = { n, at, ancestors, near };
    for (const [j, o] of graph.nodes.entries()) {
      if (reports(t, mover, o, j, context)) return true;
    }
  }
  return false;
}
