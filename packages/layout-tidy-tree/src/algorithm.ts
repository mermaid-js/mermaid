// cspell:ignore Atze Ploeg
// Pure TypeScript port of Atze van der Ploeg's (2014) linear-time non-layered tidy-tree
// algorithm ("Drawing Non-layered Tidy Trees in Linear Time", Software: Practice and Experience
// 44(12):1467-1484), adapted from `non-layered-tidy-tree-layout` (MIT). See THIRD_PARTY_NOTICES.

/** Synthetic node index for an edge-label spacer inserted between a parent and child. */
export const VIRTUAL_LABEL_INDEX = -2;

/** Returns true when `index` identifies a synthetic node rather than a `graph.nodes` entry. */
export const isVirtualNode = (index: number): boolean => index < 0;

/** A node in the canonical top-down coordinate frame of van der Ploeg's algorithm. */
export interface TidyNode {
  /** Index in `graph.nodes`, or `VIRTUAL_LABEL_INDEX` for a synthetic edge-label spacer. */
  readonly index: number;
  /** Padded breadth extent (node breadth + sibling gap). */
  readonly width: number;
  /** Padded depth extent (node depth + rank gap). */
  readonly height: number;
  /** Cumulative depth of the node's leading edge from the root. */
  readonly y: number;
  readonly children: readonly TidyNode[];

  /** Final absolute leading-edge breadth coordinate after layout. */
  x: number;
  preliminary: number;
  modifier: number;
  shift: number;
  change: number;
  leftThread: TidyNode | null;
  rightThread: TidyNode | null;
  extremeLeft: TidyNode | null;
  extremeRight: TidyNode | null;
  modSumLeft: number;
  modSumRight: number;
}

/** Linked list tracking the deepest bottom `y` of preceding left siblings (van der Ploeg's IYL). */
interface ContourBound {
  readonly lowY: number;
  readonly index: number;
  readonly next: ContourBound | null;
}

/** Constructs an initialized `TidyNode` ready for layout. */
export function createTidyNode(
  index: number,
  width: number,
  height: number,
  y: number,
  children: readonly TidyNode[]
): TidyNode {
  return {
    index,
    width,
    height,
    y,
    children,
    x: 0,
    preliminary: 0,
    modifier: 0,
    shift: 0,
    change: 0,
    leftThread: null,
    rightThread: null,
    extremeLeft: null,
    extremeRight: null,
    modSumLeft: 0,
    modSumRight: 0,
  };
}

const bottom = (node: TidyNode): number => node.y + node.height;

const nextLeftContour = (node: TidyNode): TidyNode | null =>
  node.children.length === 0 ? node.leftThread : node.children[0]!;

const nextRightContour = (node: TidyNode): TidyNode | null =>
  node.children.length === 0 ? node.rightThread : node.children[node.children.length - 1]!;

function setExtremes(node: TidyNode): void {
  const count = node.children.length;
  if (count === 0) {
    node.extremeLeft = node;
    node.extremeRight = node;
    node.modSumLeft = 0;
    node.modSumRight = 0;
    return;
  }
  const first = node.children[0]!;
  const last = node.children[count - 1]!;
  node.extremeLeft = first.extremeLeft;
  node.modSumLeft = first.modSumLeft;
  node.extremeRight = last.extremeRight;
  node.modSumRight = last.modSumRight;
}

function updateBoundList(minY: number, index: number, head: ContourBound | null): ContourBound {
  let cur = head;
  while (cur !== null && minY >= cur.lowY) {
    cur = cur.next;
  }
  return { lowY: minY, index, next: cur };
}

function distributeExtra(
  parent: TidyNode,
  i: number,
  siblingIndex: number,
  distance: number
): void {
  if (siblingIndex === i - 1) return;
  const span = i - siblingIndex;
  const step = distance / span;
  parent.children[siblingIndex + 1]!.shift += step;
  parent.children[i]!.shift -= step;
  parent.children[i]!.change -= distance - step;
}

function moveSubtree(parent: TidyNode, i: number, siblingIndex: number, distance: number): void {
  const child = parent.children[i]!;
  child.modifier += distance;
  child.modSumLeft += distance;
  child.modSumRight += distance;
  distributeExtra(parent, i, siblingIndex, distance);
}

function setLeftThread(parent: TidyNode, i: number, cl: TidyNode, modSumCl: number): void {
  const first = parent.children[0]!;
  const cur = parent.children[i]!;
  const li = first.extremeLeft!;
  li.leftThread = cl;
  const diff = modSumCl - cl.modifier - first.modSumLeft;
  li.modifier += diff;
  li.preliminary -= diff;
  first.extremeLeft = cur.extremeLeft;
  first.modSumLeft = cur.modSumLeft;
}

function setRightThread(parent: TidyNode, i: number, sr: TidyNode, modSumSr: number): void {
  const prev = parent.children[i - 1]!;
  const cur = parent.children[i]!;
  const ri = cur.extremeRight!;
  ri.rightThread = sr;
  const diff = modSumSr - sr.modifier - cur.modSumRight;
  ri.modifier += diff;
  ri.preliminary -= diff;
  cur.extremeRight = prev.extremeRight;
  cur.modSumRight = prev.modSumRight;
}

function advanceBound(bound: ContourBound, y: number): ContourBound {
  let cur = bound;
  while (cur.next !== null && y > cur.lowY) {
    cur = cur.next;
  }
  return cur;
}

interface ContourCursor {
  sr: TidyNode | null;
  modSumSr: number;
  cl: TidyNode | null;
  modSumCl: number;
}

function stepContours(cursor: ContourCursor): void {
  const sy = bottom(cursor.sr!);
  const cy = bottom(cursor.cl!);
  if (sy <= cy) {
    cursor.sr = nextRightContour(cursor.sr!);
    if (cursor.sr !== null) cursor.modSumSr += cursor.sr.modifier;
  }
  if (sy >= cy) {
    cursor.cl = nextLeftContour(cursor.cl!);
    if (cursor.cl !== null) cursor.modSumCl += cursor.cl.modifier;
  }
}

function separate(parent: TidyNode, i: number, head: ContourBound): void {
  let bound = head;
  const firstRight = parent.children[i - 1]!;
  const firstLeft = parent.children[i]!;
  const cursor: ContourCursor = {
    sr: firstRight,
    modSumSr: firstRight.modifier,
    cl: firstLeft,
    modSumCl: firstLeft.modifier,
  };

  while (cursor.sr !== null && cursor.cl !== null) {
    bound = advanceBound(bound, bottom(cursor.sr));
    const distance =
      cursor.modSumSr +
      cursor.sr.preliminary +
      cursor.sr.width -
      (cursor.modSumCl + cursor.cl.preliminary);
    if (distance > 0) {
      cursor.modSumCl += distance;
      moveSubtree(parent, i, bound.index, distance);
    }
    stepContours(cursor);
  }

  if (cursor.sr === null && cursor.cl !== null) {
    setLeftThread(parent, i, cursor.cl, cursor.modSumCl);
  } else if (cursor.sr !== null && cursor.cl === null) {
    setRightThread(parent, i, cursor.sr, cursor.modSumSr);
  }
}

function positionRoot(node: TidyNode): void {
  const first = node.children[0]!;
  const last = node.children[node.children.length - 1]!;
  node.preliminary =
    (first.preliminary + first.modifier + last.preliminary + last.modifier + last.width) / 2 -
    node.width / 2;
}

function addChildSpacing(node: TidyNode): void {
  let d = 0;
  let modSumDelta = 0;
  for (const child of node.children) {
    d += child.shift;
    modSumDelta += d + child.change;
    child.modifier += modSumDelta;
  }
}

/**
 * Computes final `x` coordinates for every node in the rooted tree in O(n) time and O(n) space,
 * using iterative traversals so arbitrarily deep chains do not overflow the call stack.
 */
export function layoutContourTree(root: TidyNode): void {
  const postOrder: TidyNode[] = [];
  const collect: TidyNode[] = [root];
  while (collect.length > 0) {
    const current = collect.pop()!;
    postOrder.push(current);
    for (const child of current.children) {
      collect.push(child);
    }
  }

  for (let k = postOrder.length - 1; k >= 0; k--) {
    const node = postOrder[k]!;
    if (node.children.length === 0) {
      setExtremes(node);
      continue;
    }
    let bound = updateBoundList(bottom(node.children[0]!.extremeLeft!), 0, null);
    for (let i = 1; i < node.children.length; i++) {
      const minY = bottom(node.children[i]!.extremeRight!);
      separate(node, i, bound);
      bound = updateBoundList(minY, i, bound);
    }
    positionRoot(node);
    setExtremes(node);
  }

  const walk: { node: TidyNode; modSum: number }[] = [{ node: root, modSum: 0 }];
  while (walk.length > 0) {
    const { node, modSum } = walk.pop()!;
    const nextMod = modSum + node.modifier;
    node.x = node.preliminary + nextMod;
    addChildSpacing(node);
    for (let i = node.children.length - 1; i >= 0; i--) {
      walk.push({ node: node.children[i]!, modSum: nextMod });
    }
  }
}
