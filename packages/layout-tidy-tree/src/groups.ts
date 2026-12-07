// Group bounding boxes, nesting hierarchy, boundary padding, sibling group separation, and
// Core-compatible title positioning (D285).
import type {
  Dir,
  LayoutGraph,
  LayoutGroup,
  LayoutModelGroup,
  Point,
} from '@mermaid-js/core/layout';
import { directionSpec } from './direction.ts';
import type { Rect } from './direction.ts';
import type { Forest } from './forest.ts';

/** Precomputed group hierarchy metadata for a graph with groups. */
export interface GroupHierarchy {
  readonly byId: ReadonlyMap<string, LayoutGroup>;
  readonly ancestors: ReadonlyMap<string, readonly string[]>;
  readonly innerFirst: readonly LayoutGroup[];
}

function collectAncestors(
  startParent: string | undefined,
  byId: ReadonlyMap<string, LayoutGroup>
): string[] {
  const chain: string[] = [];
  const seen = new Set<string>();
  let cur = startParent;
  while (cur !== undefined && byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    chain.push(cur);
    cur = byId.get(cur)!.parent;
  }
  return chain;
}

/** Builds ancestor chains and deepest-first ordering for all groups in `graph`. */
export function buildGroupHierarchy(graph: LayoutGraph): GroupHierarchy {
  const byId = new Map<string, LayoutGroup>(graph.groups.map((g) => [g.id, g]));
  const ancestors = new Map<string, readonly string[]>();

  for (const g of graph.groups) {
    ancestors.set(g.id, collectAncestors(g.parent, byId));
  }
  for (const n of graph.nodes) {
    ancestors.set(n.id, collectAncestors(n.parent, byId));
  }

  const innerFirst = [...graph.groups]
    .map((g, order) => ({ g, order, depth: ancestors.get(g.id)!.length }))
    .sort((a, b) => b.depth - a.depth || a.order - b.order)
    .map((entry) => entry.g);

  return { byId, ancestors, innerFirst };
}

function edgeSidePadding(group: LayoutGroup, direction: Dir, entering: boolean): number {
  const spec = directionSpec(direction);
  return group.padding[entering ? spec.entryPort : spec.exitPort];
}

/** Extra depth clearance needed along a tree edge that enters or exits group boundaries. */
export function groupBoundaryDepthGap(
  hierarchy: GroupHierarchy,
  parentId: string,
  childId: string,
  direction: Dir,
  spacingNode: number
): number {
  const parentSet = new Set(hierarchy.ancestors.get(parentId) ?? []);
  const childSet = new Set(hierarchy.ancestors.get(childId) ?? []);
  let total = 0;

  for (const gId of parentSet) {
    if (!childSet.has(gId)) {
      total += edgeSidePadding(hierarchy.byId.get(gId)!, direction, false);
    }
  }
  for (const gId of childSet) {
    if (!parentSet.has(gId)) {
      total += edgeSidePadding(hierarchy.byId.get(gId)!, direction, true);
    }
  }
  return total > 0 ? total + spacingNode : 0;
}

function mergeRect(target: Map<string, Rect>, id: string, rect: Rect): void {
  const existing = target.get(id);
  if (!existing) {
    target.set(id, { ...rect });
    return;
  }
  existing.x0 = Math.min(existing.x0, rect.x0);
  existing.y0 = Math.min(existing.y0, rect.y0);
  existing.x1 = Math.max(existing.x1, rect.x1);
  existing.y1 = Math.max(existing.y1, rect.y1);
}

/** Direction in which a group box widens horizontally when its title exceeds its member span. */
export type WidenMode = 'symmetric' | 'right' | 'left';

function sideBit(sideValue: number): number {
  if (sideValue === 1) return 1;
  if (sideValue === -1) return 2;
  return 4;
}

function widenModeFromMask(bits: number): WidenMode {
  if (bits === 1) return 'right';
  if (bits === 2) return 'left';
  return 'symmetric';
}

/** Computes the horizontal title-widening mode for each group so widening never encroaches on an external parent. */
export function computeGroupWidenModes(
  graph: LayoutGraph,
  hierarchy: GroupHierarchy,
  orientation: 'two-sided' | Dir,
  side: Int8Array | undefined
): ReadonlyMap<string, WidenMode> {
  const modes = new Map<string, WidenMode>();
  if (orientation === 'TB' || orientation === 'BT') return modes;
  if (orientation === 'LR' || orientation === 'RL') {
    const mode: WidenMode = orientation === 'LR' ? 'right' : 'left';
    for (const g of graph.groups) modes.set(g.id, mode);
    return modes;
  }
  const mask = new Map<string, number>();
  graph.nodes.forEach((n, idx) => {
    const bit = sideBit(side?.[idx] ?? 0);
    for (const gId of hierarchy.ancestors.get(n.id) ?? []) {
      mask.set(gId, (mask.get(gId) ?? 0) | bit);
    }
  });
  for (const g of graph.groups) {
    modes.set(g.id, widenModeFromMask(mask.get(g.id) ?? 0));
  }
  return modes;
}

function wrapContent(group: LayoutGroup, content: Rect, mode: WidenMode = 'symmetric'): Rect {
  const pad = group.padding;
  let x0 = content.x0 - pad.left;
  let x1 = content.x1 + pad.right;
  const minWidth = (group.title?.width ?? 0) + pad.left + pad.right;
  const deficit = minWidth - (x1 - x0);
  if (deficit > 0) {
    if (mode === 'right') {
      x1 += deficit;
    } else if (mode === 'left') {
      x0 -= deficit;
    } else {
      x0 -= deficit / 2;
      x1 += deficit / 2;
    }
  }
  return { x0, y0: content.y0 - pad.top, x1, y1: content.y1 + pad.bottom };
}

function closeGroupBox(
  group: LayoutGroup,
  inner: Rect,
  hierarchy: GroupHierarchy,
  boxes: Map<string, Rect>,
  content: Map<string, Rect>,
  widenModes?: ReadonlyMap<string, WidenMode>
): Rect {
  const rect = wrapContent(group, inner, widenModes?.get(group.id) ?? 'symmetric');
  boxes.set(group.id, rect);
  if (group.parent !== undefined && group.parent !== group.id && hierarchy.byId.has(group.parent)) {
    mergeRect(content, group.parent, rect);
  }
  return rect;
}

function computePopulatedGroups(
  graph: LayoutGraph,
  hierarchy: GroupHierarchy,
  boxes: Map<string, Rect>,
  widenModes?: ReadonlyMap<string, WidenMode>
): { content: Map<string, Rect>; empty: LayoutGroup[] } {
  const content = new Map<string, Rect>();
  for (const n of graph.nodes) {
    if (n.parent !== undefined && hierarchy.byId.has(n.parent)) {
      mergeRect(content, n.parent, boxes.get(n.id)!);
    }
  }

  const empty: LayoutGroup[] = [];
  for (const g of hierarchy.innerFirst) {
    const inner = content.get(g.id);
    if (!inner) {
      empty.push(g);
      continue;
    }
    closeGroupBox(g, inner, hierarchy, boxes, content, widenModes);
  }
  return { content, empty };
}

function emptyGroupStartY(boxes: ReadonlyMap<string, Rect>, spacingNode: number): number {
  let bottomY = -Infinity;
  for (const rect of boxes.values()) {
    if (rect.y1 > bottomY) bottomY = rect.y1;
  }
  return bottomY === -Infinity ? 0 : bottomY + spacingNode;
}

/** Computes bounding rectangles for all groups (populated and empty) and stores them in `boxes`. */
export function populateAllGroupBoxes(
  graph: LayoutGraph,
  hierarchy: GroupHierarchy,
  boxes: Map<string, Rect>,
  widenModes?: ReadonlyMap<string, WidenMode>
): void {
  if (graph.groups.length === 0) return;
  const { content, empty } = computePopulatedGroups(graph, hierarchy, boxes, widenModes);
  if (empty.length === 0) return;

  let cursor = emptyGroupStartY(boxes, graph.spacing.node);
  const emptySet = new Set(empty);
  for (const g of empty) {
    const inner = content.get(g.id) ?? {
      x0: 0,
      y0: cursor + g.padding.top,
      x1: 0,
      y1: cursor + g.padding.top,
    };
    const rect = closeGroupBox(g, inner, hierarchy, boxes, content);
    cursor = Math.max(cursor, rect.y1 + graph.spacing.node);
  }

  for (const g of hierarchy.innerFirst) {
    if (!emptySet.has(g)) {
      closeGroupBox(g, content.get(g.id)!, hierarchy, boxes, content, widenModes);
    }
  }
}

function collectSubtreeNodes(forest: Forest, rootIdx: number): number[] {
  const result: number[] = [];
  const stack: number[] = [rootIdx];
  while (stack.length > 0) {
    const u = stack.pop()!;
    result.push(u);
    for (const c of forest.children[u]!) stack.push(c);
  }
  return result;
}

function subtreeGroupSet(
  graph: LayoutGraph,
  hierarchy: GroupHierarchy,
  members: readonly number[],
  excluded: ReadonlySet<string>
): Set<string> {
  const groups = new Set<string>();
  for (const idx of members) {
    const id = graph.nodes[idx]!.id;
    for (const gId of hierarchy.ancestors.get(id) ?? []) {
      if (!excluded.has(gId)) groups.add(gId);
    }
  }
  return groups;
}

interface SubtreeSpan {
  readonly acrossStart: number;
  readonly acrossEnd: number;
  readonly depthStart: number;
  readonly depthEnd: number;
}

function measureSubtreeSpan(
  graph: LayoutGraph,
  members: readonly number[],
  extraGroups: readonly string[],
  boxes: ReadonlyMap<string, Rect>,
  acrossY: boolean
): SubtreeSpan {
  let acrossStart = Infinity;
  let acrossEnd = -Infinity;
  let depthStart = Infinity;
  let depthEnd = -Infinity;

  const take = (r: Rect): void => {
    const a0 = acrossY ? r.y0 : r.x0;
    const a1 = acrossY ? r.y1 : r.x1;
    const d0 = acrossY ? r.x0 : r.y0;
    const d1 = acrossY ? r.x1 : r.y1;
    if (a0 < acrossStart) acrossStart = a0;
    if (a1 > acrossEnd) acrossEnd = a1;
    if (d0 < depthStart) depthStart = d0;
    if (d1 > depthEnd) depthEnd = d1;
  };

  for (const idx of members) take(boxes.get(graph.nodes[idx]!.id)!);
  for (const gId of extraGroups) {
    const r = boxes.get(gId);
    if (r) take(r);
  }
  return { acrossStart, acrossEnd, depthStart, depthEnd };
}

/** Shared mutable layout state passed when separating overlapping sibling groups. */
export interface GroupSeparationContext {
  readonly graph: LayoutGraph;
  readonly forest: Forest;
  readonly hierarchy: GroupHierarchy;
  readonly centres: Map<string, Point>;
  readonly boxes: Map<string, Rect>;
  readonly acrossY: boolean;
  readonly widenModes?: ReadonlyMap<string, WidenMode>;
}

interface SubtreeGroupInfo {
  readonly members: readonly number[];
  readonly groups: ReadonlySet<string>;
}

function translateNodes(
  ctx: GroupSeparationContext,
  members: readonly number[],
  dx: number,
  dy: number
): void {
  for (const idx of members) {
    const id = ctx.graph.nodes[idx]!.id;
    const c = ctx.centres.get(id)!;
    const b = ctx.boxes.get(id)!;
    ctx.centres.set(id, { x: c.x + dx, y: c.y + dy });
    ctx.boxes.set(id, { x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy });
  }
}

function shiftNodes(ctx: GroupSeparationContext, members: readonly number[], delta: number): void {
  translateNodes(ctx, members, ctx.acrossY ? 0 : delta, ctx.acrossY ? delta : 0);
}

function exclusiveItems(a: ReadonlySet<string>, b: ReadonlySet<string>): string[] {
  const out: string[] = [];
  for (const id of a) {
    if (!b.has(id)) out.push(id);
  }
  return out;
}

function pairSeparationDelta(
  ctx: GroupSeparationContext,
  left: SubtreeGroupInfo,
  right: SubtreeGroupInfo
): number {
  const onlyLeft = exclusiveItems(left.groups, right.groups);
  const onlyRight = exclusiveItems(right.groups, left.groups);
  if (onlyLeft.length === 0 && onlyRight.length === 0) return 0;

  const spanL = measureSubtreeSpan(ctx.graph, left.members, onlyLeft, ctx.boxes, ctx.acrossY);
  const spanR = measureSubtreeSpan(ctx.graph, right.members, onlyRight, ctx.boxes, ctx.acrossY);
  if (spanL.depthEnd <= spanR.depthStart || spanR.depthEnd <= spanL.depthStart) return 0;

  return Math.max(0, spanL.acrossEnd + ctx.graph.spacing.node - spanR.acrossStart);
}

function separateSiblingList(
  ctx: GroupSeparationContext,
  siblings: readonly number[],
  excludedGroups: ReadonlySet<string>
): boolean {
  if (siblings.length < 2) return false;
  const infos: SubtreeGroupInfo[] = siblings.map((s) => {
    const members = collectSubtreeNodes(ctx.forest, s);
    return { members, groups: subtreeGroupSet(ctx.graph, ctx.hierarchy, members, excludedGroups) };
  });
  let shifted = false;

  for (let j = 1; j < siblings.length; j++) {
    let required = 0;
    for (let i = 0; i < j; i++) {
      const delta = pairSeparationDelta(ctx, infos[i]!, infos[j]!);
      if (delta > required) required = delta;
    }
    if (required > 0) {
      shifted = true;
      for (let k = j; k < siblings.length; k++) {
        shiftNodes(ctx, infos[k]!.members, required);
      }
      computePopulatedGroups(ctx.graph, ctx.hierarchy, ctx.boxes, ctx.widenModes);
    }
  }
  return shifted;
}

function recenterNode(
  ctx: GroupSeparationContext,
  id: string,
  firstId: string,
  lastId: string
): void {
  const c = ctx.centres.get(id)!;
  const f = ctx.centres.get(firstId)!;
  const l = ctx.centres.get(lastId)!;
  const target = ctx.acrossY ? (f.y + l.y) / 2 : (f.x + l.x) / 2;
  const delta = target - (ctx.acrossY ? c.y : c.x);
  if (delta === 0) return;
  const b = ctx.boxes.get(id)!;
  if (ctx.acrossY) {
    ctx.centres.set(id, { x: c.x, y: target });
    ctx.boxes.set(id, { x0: b.x0, y0: b.y0 + delta, x1: b.x1, y1: b.y1 + delta });
  } else {
    ctx.centres.set(id, { x: target, y: c.y });
    ctx.boxes.set(id, { x0: b.x0 + delta, y0: b.y0, x1: b.x1 + delta, y1: b.y1 });
  }
}

function postOrderNodes(forest: Forest): number[] {
  const order: number[] = [];
  const stack: number[] = [];
  for (let i = forest.roots.length - 1; i >= 0; i--) stack.push(forest.roots[i]!);
  while (stack.length > 0) {
    const u = stack.pop()!;
    order.push(u);
    for (const c of forest.children[u]!) stack.push(c);
  }
  order.reverse();
  return order;
}

function horizontalEdgeSign(
  orientation: 'two-sided' | Dir,
  childIdx: number,
  side: Int8Array | undefined
): 1 | -1 {
  if (orientation === 'LR') return 1;
  if (orientation === 'RL') return -1;
  return side?.[childIdx] === -1 ? -1 : 1;
}

function enteringHorizontalPadding(
  hierarchy: GroupHierarchy,
  entering: readonly string[],
  sign: 1 | -1
): number {
  const sideKey = sign === 1 ? 'left' : 'right';
  let total = 0;
  for (const gId of entering) {
    total += hierarchy.byId.get(gId)!.padding[sideKey];
  }
  return total;
}

function groupExitOverflow(gBox: Rect, childBox: Rect, clearance: number, sign: 1 | -1): number {
  return sign === 1 ? gBox.x1 + clearance - childBox.x0 : childBox.x1 - (gBox.x0 - clearance);
}

function exitingShiftForChild(
  ctx: GroupSeparationContext,
  parentId: string,
  childIdx: number,
  sign: 1 | -1
): number {
  const childId = ctx.graph.nodes[childIdx]!.id;
  const parentAnc = new Set(ctx.hierarchy.ancestors.get(parentId) ?? []);
  const childAnc = new Set(ctx.hierarchy.ancestors.get(childId) ?? []);
  const exiting = exclusiveItems(parentAnc, childAnc);
  if (exiting.length === 0) return 0;

  const enterPad = enteringHorizontalPadding(
    ctx.hierarchy,
    exclusiveItems(childAnc, parentAnc),
    sign
  );
  const childBox = ctx.boxes.get(childId)!;
  const clearance = ctx.graph.spacing.node + enterPad;
  let shift = 0;
  for (const gId of exiting) {
    const gBox = ctx.boxes.get(gId);
    if (gBox) shift = Math.max(shift, groupExitOverflow(gBox, childBox, clearance, sign));
  }
  return shift;
}

function clearExitedGroupsHorizontally(
  ctx: GroupSeparationContext,
  orientation: 'two-sided' | Dir,
  side: Int8Array | undefined
): void {
  if (orientation === 'TB' || orientation === 'BT') return;
  const stack: number[] = [];
  for (let i = ctx.forest.roots.length - 1; i >= 0; i--) stack.push(ctx.forest.roots[i]!);

  while (stack.length > 0) {
    const u = stack.pop()!;
    const parentId = ctx.graph.nodes[u]!.id;
    const kids = ctx.forest.children[u]!;
    for (const v of kids) {
      const sign = horizontalEdgeSign(orientation, v, side);
      const shift = exitingShiftForChild(ctx, parentId, v, sign);
      if (shift > 0) {
        translateNodes(ctx, collectSubtreeNodes(ctx.forest, v), sign * shift, 0);
        computePopulatedGroups(ctx.graph, ctx.hierarchy, ctx.boxes, ctx.widenModes);
      }
    }
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]!);
  }
}

/**
 * Separates sibling subtrees (and disconnected forest roots) whose enclosing group boxes would
 * otherwise overlap across the flow axis, then re-centres affected parents over their children.
 */
export function separateOverlappingGroups(
  ctx: GroupSeparationContext,
  orientation: 'two-sided' | Dir,
  side: Int8Array | undefined
): void {
  if (ctx.graph.groups.length === 0) return;
  computePopulatedGroups(ctx.graph, ctx.hierarchy, ctx.boxes, ctx.widenModes);
  clearExitedGroupsHorizontally(ctx, orientation, side);

  for (const u of postOrderNodes(ctx.forest)) {
    const kids = ctx.forest.children[u]!;
    if (kids.length < 2) continue;
    const parentId = ctx.graph.nodes[u]!.id;
    const excluded = new Set(ctx.hierarchy.ancestors.get(parentId) ?? []);
    const isTwoSidedRoot = side !== undefined && ctx.forest.parent[u] === -1;

    if (isTwoSidedRoot) {
      const rightKids = kids.filter((c) => side[c] === 1);
      const leftKids = kids.filter((c) => side[c] === -1);
      separateSiblingList(ctx, rightKids, excluded);
      separateSiblingList(ctx, leftKids, excluded);
    } else if (separateSiblingList(ctx, kids, excluded)) {
      const firstId = ctx.graph.nodes[kids[0]!]!.id;
      const lastId = ctx.graph.nodes[kids[kids.length - 1]!]!.id;
      recenterNode(ctx, parentId, firstId, lastId);
      computePopulatedGroups(ctx.graph, ctx.hierarchy, ctx.boxes, ctx.widenModes);
    }
  }

  separateSiblingList(ctx, ctx.forest.roots, new Set());
}

function titleAlignment(group: LayoutGroup): -1 | 0 | 1 {
  if (group.titlePosition?.endsWith('left')) return -1;
  return group.titlePosition?.endsWith('right') ? 1 : 0;
}

/** Places a group's title using Core's `titlePosition` conventions (`packages/core/src/layout/title.ts`). */
export function groupTitlePoint(group: LayoutGroup, rect: Rect): Point {
  const isBottom = group.titlePosition?.startsWith('bottom') === true;
  const align = titleAlignment(group);
  const drop = (isBottom ? group.padding.bottom : group.padding.top) / 2;
  const inset = align < 0 ? group.padding.left : group.padding.right;
  const reach = (rect.x1 - rect.x0) / 2 - inset - (group.title?.width ?? 0) / 2;
  return {
    x: (rect.x0 + rect.x1) / 2 + align * reach,
    y: isBottom ? rect.y1 - drop : rect.y0 + drop,
  };
}

/** Builds the final `LayoutModel.groups` map after diagram shift `(dx, dy)`. */
export function buildModelGroups(
  graph: LayoutGraph,
  boxes: ReadonlyMap<string, Rect>,
  dx: number,
  dy: number
): Map<string, LayoutModelGroup> {
  const groups = new Map<string, LayoutModelGroup>();
  for (const g of graph.groups) {
    const raw = boxes.get(g.id)!;
    const shifted: Rect = {
      x0: raw.x0 + dx,
      y0: raw.y0 + dy,
      x1: raw.x1 + dx,
      y1: raw.y1 + dy,
    };
    groups.set(g.id, {
      x: (shifted.x0 + shifted.x1) / 2,
      y: (shifted.y0 + shifted.y1) / 2,
      width: shifted.x1 - shifted.x0,
      height: shifted.y1 - shifted.y0,
      title: groupTitlePoint(g, shifted),
    });
  }
  return groups;
}
