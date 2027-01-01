// Ported from v12 `swimlanes/phase4.coordinates.ts` at upstream `c9b12739f` (D532).
import type { Graph, OrderedLayers, Coordinates, NodeId, EdgeRef, Node } from './helpers.ts';
import { COORDINATES } from './config.ts';
import { nestedTitleRoom } from './helpers.ts';
import { flowAxisStretch } from './direction/lrTransform.ts';
import { createTopLaneResolver, resolveTopLaneOrder } from './phase2.options.ts';
import { selfLoopRoomAcross } from './selfLoops.ts';

/** The key v12 keeps the width of the column outside every lane under. */
const NULL_LANE = 'null';

export interface CoordOptions {
  layerGap?: number; // vertical distance between layers
  nodeGap?: number; // horizontal gap between siblings inside a lane
  laneGap?: number; // horizontal gap between lanes (clusters)
  direction?: 'TB' | 'LR' | 'BT' | 'RL'; // layout direction for proper spacing
  laneOrder?: string[];
}

/** The room one rank gap keeps for nested group titles. */
interface TitleGap {
  room: number;
  /** The groups whose titles stand in the gap. */
  groups: Set<NodeId>;
}

/**
 * The room each rank gap needs for nested group titles, keyed by the gap after rank `i`. A
 * title sits before its group's first rank, or past its last in BT, which is mirrored later.
 * Groups nested in one another that open at the same gap stack their titles there.
 */
function nestedTitleGaps(
  nodes: readonly Node[],
  rankOf: ReadonlyMap<NodeId, number>,
  bt: boolean
): Map<number, TitleGap> {
  const kids = new Map<NodeId, Node[]>();
  for (const n of nodes) {
    if (!n.parentId) continue;
    const list = kids.get(n.parentId);
    if (list) list.push(n);
    else kids.set(n.parentId, [n]);
  }
  const gapCache = new Map<NodeId, number | undefined>();
  const visiting = new Set<NodeId>();
  const gapOf = (id: NodeId): number | undefined => {
    if (gapCache.has(id)) return gapCache.get(id);
    if (visiting.has(id)) return undefined;
    visiting.add(id);
    let best: number | undefined;
    for (const n of kids.get(id) ?? []) {
      const g = n.isGroup ? gapOf(n.id) : rankOf.get(n.id);
      if (g === undefined) continue;
      const gap = n.isGroup || bt ? g : g - 1;
      if (best === undefined || (bt ? gap > best : gap < best)) best = gap;
    }
    visiting.delete(id);
    gapCache.set(id, best);
    return best;
  };
  const roomCache = new Map<NodeId, number>();
  const roomAt = (group: Node, gap: number): number => {
    const cached = roomCache.get(group.id);
    if (cached !== undefined) return cached;
    if (visiting.has(group.id)) return 0;
    visiting.add(group.id);
    let inner = 0;
    for (const c of kids.get(group.id) ?? []) {
      if (c.isGroup && gapOf(c.id) === gap) inner = Math.max(inner, roomAt(c, gap));
    }
    visiting.delete(group.id);
    const total = nestedTitleRoom(group) + inner;
    roomCache.set(group.id, total);
    return total;
  };
  const gaps = new Map<number, TitleGap>();
  for (const group of nodes) {
    if (!group.isGroup || !group.parentId) continue;
    const gap = gapOf(group.id);
    if (gap === undefined) continue;
    const at = gaps.get(gap) ?? { room: 0, groups: new Set() };
    at.room = Math.max(at.room, roomAt(group, gap));
    at.groups.add(group.id);
    gaps.set(gap, at);
  }
  return gaps;
}

/**
 * How far a label in a gap with titles stands off the gap's middle, to leave their room free: it
 * lies inside the titled group, next to its members, or outside it, next to the other rank.
 */
function labelOffTitles(
  titles: TitleGap | undefined,
  getNode: (id: NodeId) => Node | undefined,
  labelId: NodeId,
  bt: boolean
): number {
  if (!titles) return 0;
  const around = new Set<NodeId>();
  for (let g = getNode(labelId)?.parentId; g && !around.has(g); g = getNode(g)?.parentId)
    around.add(g);
  const inside = [...titles.groups].some((id) => around.has(id));
  return (inside === bt ? -titles.room : titles.room) / 2;
}

/**
 * For LR and RL, where a row is turned upright: the title room between `ids[i]` and the node below
 * it, for the groups that open between the two.
 */
function titleRoomBetween(g: Graph, ids: readonly NodeId[], i: number): number {
  const groupsOf = (id: NodeId): Node[] => {
    const out: Node[] = [];
    let n = g.nodeById.get(g.nodeById.get(id)?.parentId ?? '');
    for (; n?.parentId && !out.includes(n); n = g.nodeById.get(n.parentId)) out.push(n);
    return out;
  };
  const above = groupsOf(ids[i]!);
  return groupsOf(ids[i + 1]!)
    .filter((n) => !above.includes(n))
    .reduce((sum, n) => sum + nestedTitleRoom(n), 0);
}

/** A labelled edge within one rank: its label sits in the target's row. */
interface RowLabel {
  labelId: NodeId;
  rank: number;
  lane: string | null;
  /** The side of the row's nodes the edge comes in from. */
  side: 'before' | 'after';
}

/** A labelled edge whose label spans the gap between two ranks. */
interface GapLabel {
  labelId: NodeId;
  start: NodeId;
  end: NodeId;
  gap: number;
  crossesLanes: boolean;
}

/** Gap between adjacent siblings `ids[i]` and `ids[i + 1]` in one lane row, widening for self-loops. */
function rowSiblingGap(
  ids: readonly NodeId[],
  i: number,
  nodeGap: number,
  loopRoom: ReadonlyMap<NodeId, number>,
  edgesBefore: ReadonlySet<NodeId>,
  edgesAfter: ReadonlySet<NodeId>
): number {
  const left = ids[i]!;
  const right = ids[i + 1]!;
  const leftNeed = i > 0 || edgesBefore.has(left) ? (loopRoom.get(left) ?? 0) : 0;
  const rightNeed =
    i + 1 < ids.length - 1 || edgesAfter.has(right) ? (loopRoom.get(right) ?? 0) : 0;
  return Math.max(nodeGap, leftNeed, rightNeed);
}

/** Total width of `ids` in one lane row, including sibling gaps. */
function rowNodesWidth(
  ids: readonly NodeId[],
  getWidth: (id: NodeId) => number,
  gapAt: (i: number) => number
): number {
  let total = 0;
  for (let i = 0; i < ids.length; i++) {
    total += getWidth(ids[i]!);
    if (i + 1 < ids.length) total += gapAt(i);
  }
  return total;
}

/**
 * Positions every node, and seeds each edge label (which has no rank) where the
 * layout keeps room for it:
 * - the label of an edge between two ranks widens the gap between them by the
 *   label's extent along the flow, in every direction;
 * - the label of an edge within one rank (a cross-lane edge) sits in that row,
 *   beyond the target lane's nodes on the side the edge comes in from. The lane
 *   widens on both sides, so its nodes stay centred where they would be without
 *   the label.
 */
// eslint-disable-next-line max-lines-per-function, complexity -- v12's function kept whole so upstream fixes port by hand (D532)
export function assignCoordinates(
  ordered: OrderedLayers,
  gWithDummies: Graph,
  opts?: CoordOptions
): Coordinates {
  const layerGap = opts?.layerGap ?? COORDINATES.DEFAULT_LAYER_GAP;
  const nodeGap = opts?.nodeGap ?? COORDINATES.DEFAULT_NODE_GAP;
  const laneGap = opts?.laneGap ?? nodeGap * 2;
  const direction = opts?.direction ?? 'TB';
  const isHorizontal = direction === 'LR' || direction === 'RL';

  const x = Object.create(null) as Record<NodeId, number>;
  const y = Object.create(null) as Record<NodeId, number>;

  const labelById = new Map<NodeId, Node>(
    gWithDummies.layout.nodes.filter((n) => n.isEdgeLabel).map((n) => [n.id, n])
  );
  const getNode = (id: NodeId) => labelById.get(id) ?? gWithDummies.nodeById.get(id);
  const getWidth = (id: NodeId) => getNode(id)?.width ?? 0;
  const getHeight = (id: NodeId) => getNode(id)?.height ?? 0;
  const topLaneOfNode = createTopLaneResolver(gWithDummies);
  const labelLane = new Map<NodeId, string | null>();
  const topLaneOf = (id: NodeId) =>
    labelLane.has(id) ? (labelLane.get(id) ?? null) : topLaneOfNode(id);
  const laneOrderGlobal = resolveTopLaneOrder(gWithDummies, opts?.laneOrder);

  const lanesUsedSet = new Set<string | null>();
  for (const layer of ordered.layers) {
    for (const id of layer) {
      lanesUsedSet.add(topLaneOfNode(id));
    }
  }
  const hasNullLane = lanesUsedSet.has(null);
  const lanesUsed = laneOrderGlobal.filter((L) => lanesUsedSet.has(L));
  const laneOrderColumns: (string | null)[] = [...(hasNullLane ? [null] : []), ...lanesUsed];

  const layers = ordered.layers;
  const rankOf = new Map<NodeId, number>();
  for (const [li, layer] of layers.entries()) {
    for (const id of layer) {
      rankOf.set(id, li);
    }
  }
  const rowLabels: RowLabel[] = [];
  const gapLabels: GapLabel[] = [];
  const unrankedLabels: { labelId: NodeId; near: NodeId }[] = [];
  for (const edge of gWithDummies.layout.edges) {
    const labelId = edge.labelNodeId;
    const start = edge.start;
    const end = edge.end;
    // Self-loops are placed with their labels after routing (`selfLoops.ts`), once busy faces are known.
    if (!labelId || !labelById.has(labelId) || start === end) {
      continue;
    }
    const rs = rankOf.get(start);
    const rt = rankOf.get(end);
    if (rs === undefined || rt === undefined) {
      const near = rs === undefined ? end : start;
      const nearRank = rankOf.get(near);
      if (nearRank === undefined) {
        // Neither end has a rank: the label has nothing to sit between or beside.
        unrankedLabels.push({ labelId, near });
        continue;
      }
      // Changed from v12, which put the label on the ranked end: an end without a rank (a group)
      // leaves the label nothing to sit between, so it sits in the ranked end's row, beyond that
      // lane's nodes on the side the other end lies.
      const other = near === start ? end : start;
      const lane = topLaneOfNode(near);
      const order = (id: string | null) => laneOrderGlobal.indexOf(id ?? '');
      labelLane.set(labelId, lane);
      rowLabels.push({
        labelId,
        rank: nearRank,
        lane,
        side: order(topLaneOfNode(other) ?? other) < order(lane) ? 'before' : 'after',
      });
      continue;
    }
    labelLane.set(labelId, topLaneOfNode(end));
    if (rs === rt) {
      const column = (id: NodeId) => laneOrderColumns.indexOf(topLaneOfNode(id));
      rowLabels.push({
        labelId,
        rank: rt,
        lane: topLaneOfNode(end),
        side: column(start) < column(end) ? 'before' : 'after',
      });
      continue;
    }
    const lo = Math.min(rs, rt);
    const hi = Math.max(rs, rt);
    gapLabels.push({
      labelId,
      start,
      end,
      gap: lo + Math.floor((hi - lo - 1) / 2),
      crossesLanes: topLaneOfNode(start) !== topLaneOfNode(end),
    });
  }

  const layerHeights: number[] = layers.map((layer) =>
    layer.reduce((m, v) => Math.max(m, getHeight(v)), 0)
  );
  for (const { labelId, rank } of rowLabels) {
    layerHeights[rank] = Math.max(layerHeights[rank]!, getHeight(labelId));
  }

  // LR/RL transforms turn width into horizontal span, so widen layer gaps up front.
  const extraLayerGaps: number[] = layers.map(() => 0);
  if (isHorizontal) {
    for (let i = 0; i + 1 < layers.length; i++) {
      const thisLayerMaxWidth = layers[i]!.reduce((m, v) => Math.max(m, getWidth(v)), 0);
      const nextLayerMaxWidth = layers[i + 1]!.reduce((m, v) => Math.max(m, getWidth(v)), 0);
      const thisLayerMaxHeight = layerHeights[i]!;
      const nextLayerMaxHeight = layerHeights[i + 1]!;

      const normalSpacing = thisLayerMaxHeight / 2 + nextLayerMaxHeight / 2;
      const requiredSpacing = (thisLayerMaxWidth + nextLayerMaxWidth) / 2;
      extraLayerGaps[i] = Math.max(0, requiredSpacing - normalSpacing - layerGap);
    }
  }
  // A gap holding a label grows by the label's extent along the flow plus clearance
  // on both sides. It keeps its own spacing as well, because that is where the router
  // runs edges across the gap, and a label squeezed into it has nowhere to dodge them.
  // Labels sharing a gap sit side by side, so the tallest one decides.
  // The LR/RL transform stretches the flow axis, so a label's extent is reserved divided
  // by that stretch and measures its own width once transformed.
  const flowStretch = isHorizontal ? flowAxisStretch(gWithDummies.layout.nodes) : 1;
  const labelGapNeed: number[] = layers.map(() => 0);
  for (const { labelId, gap } of gapLabels) {
    const extent = isHorizontal ? getWidth(labelId) : getHeight(labelId);
    const need = (extent + 2 * COORDINATES.EDGE_LABEL_CLEARANCE) / flowStretch;
    labelGapNeed[gap] = Math.max(labelGapNeed[gap]!, need);
  }
  for (const [gap, need] of labelGapNeed.entries()) {
    extraLayerGaps[gap]! += need;
  }

  const loopRoom = selfLoopRoomAcross(gWithDummies.layout, isHorizontal);
  const crossBefore = new Set<NodeId>();
  const crossAfter = new Set<NodeId>();
  if (loopRoom.size > 0) {
    const colOf = (id: NodeId) => laneOrderColumns.indexOf(topLaneOfNode(id));
    for (const e of gWithDummies.layout.edges) {
      if (e.isLayoutOnly || e.start === e.end) continue;
      const [cs, ct] = [colOf(e.start), colOf(e.end)];
      if (cs < 0 || ct < 0 || cs === ct) continue;
      if (ct < cs) crossBefore.add(e.start);
      if (ct > cs) crossAfter.add(e.start);
      if (cs < ct) crossBefore.add(e.end);
      if (cs > ct) crossAfter.add(e.end);
    }
  }
  const gapFor = (ids: readonly NodeId[]) => (i: number) =>
    (loopRoom.size === 0
      ? nodeGap
      : rowSiblingGap(ids, i, nodeGap, loopRoom, crossBefore, crossAfter)) +
    (isHorizontal ? titleRoomBetween(gWithDummies, ids, i) : 0);

  // LR/RL turn the lane positions but keep boxes upright. Preserve the existing
  // spacing for wide boxes and reserve their full height when they are taller.
  const crossSize = (id: NodeId) =>
    isHorizontal ? Math.max(getWidth(id), getHeight(id)) : getWidth(id);

  const laneWidth = Object.create(null) as Record<string, number>;
  for (const L of lanesUsed) {
    laneWidth[L] = 0;
  }
  if (hasNullLane) {
    laneWidth[NULL_LANE] = 0;
  }
  for (const layer of layers) {
    const perLane = Object.create(null) as Record<string, string[]>;
    const nullIds: string[] = [];
    for (const id of layer) {
      const L = topLaneOf(id);
      if (L === null) {
        nullIds.push(id);
      } else {
        (perLane[L] ??= []).push(id);
      }
    }
    for (const [L, ids] of Object.entries(perLane)) {
      const total = rowNodesWidth(ids, crossSize, gapFor(ids));
      laneWidth[L] = Math.max(laneWidth[L] ?? 0, total);
    }
    if (hasNullLane && nullIds.length) {
      const totalNull = rowNodesWidth(nullIds, crossSize, gapFor(nullIds));
      laneWidth[NULL_LANE] = Math.max(laneWidth[NULL_LANE] ?? 0, totalNull);
    }
  }
  // Labels between ranks are anchored inside their lane, so the lane must hold them.
  // Those in one gap and lane sit side by side, so the lane holds their combined width.
  const gapLabelGroups = new Map<string, GapLabel[]>();
  for (const label of gapLabels) {
    const key = `${label.gap}:${topLaneOf(label.labelId)}`;
    const group = gapLabelGroups.get(key);
    if (group) {
      group.push(label);
    } else {
      gapLabelGroups.set(key, [label]);
    }
  }
  for (const group of gapLabelGroups.values()) {
    const L = topLaneOf(group[0]!.labelId);
    if (L !== null) {
      const span = group.reduce(
        (sum, l, i) => sum + getWidth(l.labelId) + (i > 0 ? nodeGap : 0),
        0
      );
      laneWidth[L] = Math.max(laneWidth[L] ?? 0, span);
    }
  }
  // Labels in a row stack outward from the row's nodes on their side. The lane grows
  // by the wider side on both sides, so the nodes keep the lane's centre.
  const rowLabelSpans = new Map<string, number>();
  for (const { labelId, rank, lane, side } of rowLabels) {
    const key = `${rank}:${lane}:${side}`;
    rowLabelSpans.set(key, (rowLabelSpans.get(key) ?? 0) + nodeGap + getWidth(labelId));
  }
  const rowLabelSpan = (rank: number, lane: string | null, side: RowLabel['side']) =>
    rowLabelSpans.get(`${rank}:${lane}:${side}`) ?? 0;
  for (const { rank, lane } of rowLabels) {
    const rowIds = layers[rank]!.filter((id) => topLaneOf(id) === lane);
    const nodesWidth = rowNodesWidth(rowIds, crossSize, gapFor(rowIds));
    const side = Math.max(rowLabelSpan(rank, lane, 'before'), rowLabelSpan(rank, lane, 'after'));
    const key = lane ?? NULL_LANE;
    laneWidth[key] = Math.max(laneWidth[key] ?? 0, nodesWidth + 2 * side);
  }

  const centerX = new Map<string | null, number>();
  {
    const widths = laneOrderColumns.map((L) => laneWidth[L ?? NULL_LANE] ?? 0);
    const totalW =
      widths.reduce((a, b) => a + b, 0) + laneGap * Math.max(0, laneOrderColumns.length - 1);
    let cursor = -totalW / 2;
    for (let i = 0; i < laneOrderColumns.length; i++) {
      const L = laneOrderColumns[i]!;
      const w = widths[i] ?? 0;
      const cx = cursor + w / 2;
      centerX.set(L, cx);
      cursor += w;
      if (i < laneOrderColumns.length - 1) {
        cursor += laneGap;
      }
    }
  }

  const gapCenterY: number[] = [];
  // A nested group's title sits above its members: open the rank gap on that side for it.
  const titleGaps = isHorizontal
    ? new Map<number, TitleGap>()
    : nestedTitleGaps(gWithDummies.layout.nodes, rankOf, direction === 'BT');
  for (const [gap, { room }] of titleGaps) {
    // On top of a label's room: the label of an edge into the group lies inside it.
    if (gap >= 0 && gap + 1 < layers.length) extraLayerGaps[gap]! += room;
  }
  let yOffset = 0;
  for (const [li, layer] of layers.entries()) {
    const layerH = layerHeights[li] ?? 0;

    const byLane = new Map<string | null, NodeId[]>();
    for (const id of layer) {
      const laneId = topLaneOf(id);
      const arr = byLane.get(laneId) ?? [];
      arr.push(id);
      byLane.set(laneId, arr);
    }

    for (const L of laneOrderColumns) {
      const nodesInLane = byLane.get(L) ?? [];
      if (nodesInLane.length === 0) {
        continue;
      }
      const cx = centerX.get(L)!;
      if (nodesInLane.length === 1) {
        const id = nodesInLane[0]!;
        x[id] = cx;
        y[id] = yOffset + layerH / 2;
      } else {
        // Preserve phase 3 order while spreading nodes around the lane center.
        const widths = nodesInLane.map(crossSize);
        const gap = gapFor(nodesInLane);
        const total = rowNodesWidth(nodesInLane, crossSize, gap);
        let start = cx - total / 2;
        for (const [i, id] of nodesInLane.entries()) {
          const w = widths[i]!;
          x[id] = start + w / 2;
          y[id] = yOffset + layerH / 2;
          start += w + (i + 1 < nodesInLane.length ? gap(i) : 0);
        }
      }
    }

    const gapSize = layerGap + (extraLayerGaps[li] ?? 0);
    gapCenterY[li] = yOffset + layerH + gapSize / 2;
    yOffset += layerH + gapSize;
  }

  // A row label goes beyond the row's nodes in its lane, on the side the edge comes
  // in from; several on one side stack outward in the order they were declared.
  const rowEdge = new Map<string, number>();
  for (const { labelId, rank, lane, side } of rowLabels) {
    const key = `${rank}:${lane}:${side}`;
    if (!rowEdge.has(key)) {
      const inRow = layers[rank]!.filter((id) => topLaneOf(id) === lane);
      const edges = inRow.map((id) =>
        side === 'before' ? x[id]! - crossSize(id) / 2 : x[id]! + crossSize(id) / 2
      );
      rowEdge.set(key, side === 'before' ? Math.min(...edges) : Math.max(...edges));
    }
    const w = getWidth(labelId);
    const at = rowEdge.get(key)! + (side === 'before' ? -1 : 1) * (nodeGap + w / 2);
    x[labelId] = at;
    y[labelId] = y[layers[rank]!.find((id) => topLaneOf(id) === lane)!]!;
    rowEdge.set(key, at + (side === 'before' ? -1 : 1) * (w / 2));
  }

  // A label between ranks starts in the middle of its gap: over the target, where
  // the router drops a cross-lane edge into the target's lane, or between the two
  // ends of an edge inside one lane.
  // Labels that would start on top of each other in one gap and lane are spread side
  // by side, in the order they were declared, around where they would have started.
  for (const group of gapLabelGroups.values()) {
    const wanted = group.map(({ start, end, crossesLanes }) =>
      crossesLanes ? x[end]! : ((x[start] ?? 0) + (x[end] ?? 0)) / 2
    );
    const order = group.map((_, i) => i).sort((a, b) => wanted[a]! - wanted[b]! || a - b);
    const placed: number[] = [];
    let right = -Infinity;
    for (const i of order) {
      const w = getWidth(group[i]!.labelId);
      placed[i] = Math.max(wanted[i]!, right + nodeGap + w / 2);
      right = placed[i] + w / 2;
    }
    const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
    const shift = mean(wanted) - mean(placed);
    for (const [i, { labelId, gap }] of group.entries()) {
      x[labelId] = placed[i]! + shift;
      y[labelId] =
        gapCenterY[gap]! + labelOffTitles(titleGaps.get(gap), getNode, labelId, direction === 'BT');
    }
  }

  // A label with no ranked endpoint to follow stays on the other endpoint, or at the origin.
  for (const { labelId, near } of unrankedLabels) {
    x[labelId] = x[near] ?? 0;
    y[labelId] = y[near] ?? 0;
  }

  // Align dummy chains for each original edge: set dummy x to midpoint between src and dst.
  const byRef = new Map<string, EdgeRef[]>();
  for (const e of gWithDummies.edges) {
    const rid = e.ref.id;
    if (!byRef.has(rid)) {
      byRef.set(rid, []);
    }
    byRef.get(rid)!.push(e);
  }
  for (const [, chainEdges] of byRef) {
    if (chainEdges.length === 0) {
      continue;
    }
    const ref = chainEdges[0]!.ref;
    const src = ref.start;
    const dst = ref.end;
    const midX = Math.round(((x[src] ?? 0) + (x[dst] ?? 0)) / 2);
    const involved = new Set<NodeId>();
    for (const e of chainEdges) {
      involved.add(e.src);
      involved.add(e.dst);
    }
    for (const vid of involved) {
      if (vid === src || vid === dst) {
        continue;
      }
      const node = gWithDummies.nodeById.get(vid);
      if (node?.isDummy) {
        x[vid] = midX;
      }
    }
  }

  return { x, y };
}
