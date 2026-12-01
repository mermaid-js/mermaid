// Self-loops, which v12's router skips (`orthogonalRouter/router.ts`: "Skip self-loops") and v12's
// renderer drew without points. v13's model needs a route for every edge, so each self-loop gets
// a right-angled loop off a free side of its node, in final coordinates, after post-processing
// (issue #1546).
// - Both labelled and unlabelled loops choose the first side free of other edges (across the flow
//   first: right/left for TB/BT, bottom/top for LR/RL; then in, then out) where the loop and its
//   label stay clear of every other node, label and route once the lane widens to hold them.
// - A labelled loop's far leg runs through its label's centre, standing clear of the arrowhead; an
//   unlabelled loop stands off by `LOOP` (matching `layered`'s loop standoff).
// - When a cross-flow loop would cross a lane divider, `widenLaneSide` grows that side of the lane
//   so the loop and its label stay inside the lane without creating an empty band on the other side.
import type { Box } from '../types.ts';
import type { Edge, LayoutData, Node } from './layoutData.ts';
import { buildLaneModel, type LaneModel } from './lanes.ts';
import { growGroupToBox, isPlaced, widenLaneSide } from './laneFit.ts';

type Side = 'top' | 'right' | 'bottom' | 'left';
type Axis = 'x' | 'y';

interface Pt {
  x: number;
  y: number;
}

interface Candidate {
  points: Pt[];
  labelCenter?: Pt;
  labelBox?: Box;
  outerEdge: number;
  reach: number;
  bounds: Box;
}

interface ShiftPlan {
  axis: Axis;
  laneSide: 'lo' | 'hi';
  grow: number;
  cut: number;
  shiftCandidate: number;
}

interface StackEntry {
  reach: number;
  count: number;
}

/** How far an unlabelled loop stands off its node (matches `layered`'s `M.loop`). */
const LOOP = 26;
/** Minimum room between a node's face and the near edge of a self-loop's label (clears arrowhead). */
const LABEL_CLEARANCE = 16;
/** Room kept between a labelled loop's legs and the label box (clears rounded corners). */
const LABEL_GAP = 5;
/** Extra standoff between nested self-loops stacked on the same side of one node. */
const STACK_GAP = 12;
/** Leg spread per nested loop on one side so legs and arrowheads stay apart. */
const LEG_STEP = 6;
/** How far a leg keeps from the node's corners (clears `EPS_CORNER = 3`). */
const CORNER = 4;
/** Buffer under which a candidate loop or label counts as meeting an obstacle (clears `EPS_BORDER = 2`). */
const CLEAR_BUFFER = 3;
/** Distance under which a route end counts as sitting on a node's side. */
const SIDE_TOUCH = 1;
/** Room kept between a self-loop (or its label) and a lane border (matches `laneFit.ts` `MARGIN`). */
const LANE_MARGIN = 10;

const centre = (n: Node): Pt => ({ x: n.x ?? 0, y: n.y ?? 0 });

const boxFromCenter = (c: Pt, w: number, h: number): Box => ({
  left: c.x - w / 2,
  right: c.x + w / 2,
  top: c.y - h / 2,
  bottom: c.y + h / 2,
});

const rectOf = (n: Node): Box => boxFromCenter(centre(n), n.width ?? 0, n.height ?? 0);

const across = (side: Side): boolean => side === 'left' || side === 'right';

const toPoint = (side: Side, u: number, v: number): Pt =>
  across(side) ? { x: v, y: u } : { x: u, y: v };

/** Standoff to the far leg and total outer reach of a self-loop with label extent `labelOut`. */
function selfLoopReach(
  labelOut: number | undefined,
  extraOut = 0
): { standoff: number; reach: number } {
  if (labelOut === undefined) {
    const standoff = LOOP + extraOut;
    return { standoff, reach: standoff };
  }
  const standoff = Math.max(LOOP + extraOut, LABEL_CLEARANCE + extraOut + labelOut / 2);
  return { standoff, reach: standoff + labelOut / 2 };
}

/**
 * Room across the flow each node with a self-loop needs beside it (its largest loop reach plus
 * lane margin), for sibling spacing in multi-node rows (`phase4.coordinates.ts`).
 */
export function selfLoopRoomAcross(layout: LayoutData, isHorizontal: boolean): Map<string, number> {
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));
  const room = new Map<string, number>();
  for (const edge of layout.edges) {
    if (edge.isLayoutOnly || edge.start !== edge.end) continue;
    const label = edge.labelNodeId ? byId.get(edge.labelNodeId) : undefined;
    const labelOut = label ? ((isHorizontal ? label.height : label.width) ?? 0) : undefined;
    const need = selfLoopReach(labelOut).reach + LANE_MARGIN;
    room.set(edge.start, Math.max(room.get(edge.start) ?? 0, need));
  }
  return room;
}

/** The node's side line (`v`) and its span along the side (`u`). */
function sideFrame(node: Node, side: Side): { edge: number; lo: number; hi: number; mid: number } {
  const r = rectOf(node);
  const edge = { left: r.left, right: r.right, top: r.top, bottom: r.bottom }[side];
  const [lo, hi] = across(side) ? [r.top, r.bottom] : [r.left, r.right];
  return { edge, lo, hi, mid: (lo + hi) / 2 };
}

/** The legs' offsets along the side, either side of its middle, spreading outward as loops stack. */
function legOffset(sideLength: number, labelAcross: number | undefined, nestLevel: number): number {
  const most = Math.max(0, sideLength / 2 - CORNER);
  const base = labelAcross === undefined ? sideLength / 4 : labelAcross / 2 + LABEL_GAP;
  return Math.min(base + nestLevel * LEG_STEP, most);
}

/** Bounding box covering `points` and optional `labelBox`. */
function boundsOf(points: readonly Pt[], labelBox?: Box): Box {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const p of points) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  if (labelBox) {
    left = Math.min(left, labelBox.left);
    right = Math.max(right, labelBox.right);
    top = Math.min(top, labelBox.top);
    bottom = Math.max(bottom, labelBox.bottom);
  }
  return { left, right, top, bottom };
}

/** Builds a 4-point right-angled self-loop candidate on `side` of `node`. */
function buildCandidate(
  node: Node,
  side: Side,
  label: Node | undefined,
  extraOut: number,
  nestLevel: number
): Candidate {
  const f = sideFrame(node, side);
  const out = side === 'right' || side === 'bottom' ? 1 : -1;
  const labelOut = label ? ((across(side) ? label.width : label.height) ?? 0) : undefined;
  const labelAcross = label ? ((across(side) ? label.height : label.width) ?? 0) : undefined;
  const { standoff, reach } = selfLoopReach(labelOut, extraOut);
  const far = f.edge + out * standoff;
  const offset = legOffset(f.hi - f.lo, labelAcross, nestLevel);
  const [a, b] = [f.mid - offset, f.mid + offset];
  const points = [
    toPoint(side, a, f.edge),
    toPoint(side, a, far),
    toPoint(side, b, far),
    toPoint(side, b, f.edge),
  ];
  const labelCenter = label ? toPoint(side, f.mid, far) : undefined;
  const labelBox = labelCenter
    ? boxFromCenter(labelCenter, label!.width ?? 0, label!.height ?? 0)
    : undefined;
  return {
    points,
    labelCenter,
    labelBox,
    outerEdge: f.edge + out * reach,
    reach,
    bounds: boundsOf(points, labelBox),
  };
}

/** The faces a self-loop tries, in order: across the flow, then in, then out. */
function preferredSides(direction: string): Side[] {
  switch (direction) {
    case 'LR':
      return ['bottom', 'top', 'left', 'right'];
    case 'RL':
      return ['bottom', 'top', 'right', 'left'];
    case 'BT':
      return ['right', 'left', 'bottom', 'top'];
    default:
      return ['right', 'left', 'top', 'bottom'];
  }
}

/** The side of `node` that `p` lies on, if it lies on the node's border. */
function sideAt(node: Node, p: Pt): Side | undefined {
  const r = rectOf(node);
  if (Math.abs(p.x - r.left) <= SIDE_TOUCH) return 'left';
  if (Math.abs(p.x - r.right) <= SIDE_TOUCH) return 'right';
  if (Math.abs(p.y - r.top) <= SIDE_TOUCH) return 'top';
  if (Math.abs(p.y - r.bottom) <= SIDE_TOUCH) return 'bottom';
  return undefined;
}

const boxesMeet = (a: Box, b: Box, buf: number): boolean =>
  a.left - buf < b.right &&
  b.left < a.right + buf &&
  a.top - buf < b.bottom &&
  b.top < a.bottom + buf;

const segmentBox = (a: Pt, b: Pt): Box => ({
  left: Math.min(a.x, b.x),
  right: Math.max(a.x, b.x),
  top: Math.min(a.y, b.y),
  bottom: Math.max(a.y, b.y),
});

const shiftPt = (p: Pt, axis: Axis, by: number): Pt => {
  if (by === 0) return p;
  return axis === 'x' ? { x: p.x + by, y: p.y } : { x: p.x, y: p.y + by };
};

const shiftBox = (b: Box, axis: Axis, by: number): Box => {
  if (by === 0) return b;
  return axis === 'x'
    ? { ...b, left: b.left + by, right: b.right + by }
    : { ...b, top: b.top + by, bottom: b.bottom + by };
};

const shiftCoord = (p: Pt, plan: ShiftPlan): Pt =>
  plan.grow > 0 && p[plan.axis] >= plan.cut ? shiftPt(p, plan.axis, plan.grow) : p;

/** Whether `side` runs across the diagram's flow direction. */
const isCrossSide = (sideways: boolean, side: Side): boolean =>
  sideways ? side === 'top' || side === 'bottom' : side === 'left' || side === 'right';

/** How `lane` would widen on `side` so `outerEdge` keeps `(nestedDepth + 1) * LANE_MARGIN` inside. */
function laneWidening(
  direction: string,
  lane: Node | undefined,
  side: Side,
  outerEdge: number,
  nestedDepth: number
): ShiftPlan {
  const sideways = direction === 'LR' || direction === 'RL';
  const axis: Axis = sideways ? 'y' : 'x';
  if (!isCrossSide(sideways, side) || !lane || !isPlaced(lane)) {
    return { axis, laneSide: 'hi', grow: 0, cut: Infinity, shiftCandidate: 0 };
  }
  const half = ((axis === 'x' ? lane.width : lane.height) ?? 0) / 2;
  const center = lane[axis] ?? 0;
  const margin = (nestedDepth + 1) * LANE_MARGIN;
  if (side === 'left' || side === 'top') {
    const lo = center - half;
    const grow = Math.max(0, lo + margin - outerEdge);
    return { axis, laneSide: 'lo', grow, cut: lo + 0.5, shiftCandidate: grow };
  }
  const hi = center + half;
  const grow = Math.max(0, outerEdge - (hi - margin));
  return { axis, laneSide: 'hi', grow, cut: hi - 0.5, shiftCandidate: 0 };
}

/** Whether `points` and `labelBox` stay clear of `target` by `CLEAR_BUFFER`. */
function candidateHitsBox(points: readonly Pt[], labelBox: Box | undefined, target: Box): boolean {
  if (labelBox && boxesMeet(labelBox, target, CLEAR_BUFFER)) return true;
  for (let i = 1; i < points.length; i++) {
    if (boxesMeet(segmentBox(points[i - 1]!, points[i]!), target, CLEAR_BUFFER)) return true;
  }
  return false;
}

/** Candidate points and optional label box shifted by `plan.shiftCandidate`. */
function shiftedCandidate(
  candidate: Candidate,
  plan: ShiftPlan
): { pts: Pt[]; lBox: Box | undefined } {
  const pts = candidate.points.map((p) => shiftPt(p, plan.axis, plan.shiftCandidate));
  const lBox = candidate.labelBox
    ? shiftBox(candidate.labelBox, plan.axis, plan.shiftCandidate)
    : undefined;
  return { pts, lBox };
}

/** Whether shifted `pts` or `lBox` hits any other placed non-group node (including foreign labels). */
function hitsOtherNode(
  data: LayoutData,
  node: Node,
  label: Node | undefined,
  pts: readonly Pt[],
  lBox: Box | undefined,
  plan: ShiftPlan
): boolean {
  for (const n of data.nodes) {
    if (n === node || n === label || n.isGroup || n.x === undefined || n.y === undefined) continue;
    const by = plan.grow > 0 && n[plan.axis]! >= plan.cut ? plan.grow : 0;
    if (candidateHitsBox(pts, lBox, shiftBox(rectOf(n), plan.axis, by))) return true;
  }
  return false;
}

/** Visits every shifted segment box of every routed edge other than `edge`. */
function someEdgeSegment(
  data: LayoutData,
  edge: Edge,
  plan: ShiftPlan,
  predicate: (seg: Box) => boolean
): boolean {
  for (const e of data.edges) {
    const ePts = e.points;
    if (e === edge || e.isLayoutOnly || !ePts || ePts.length < 2) continue;
    for (let j = 1; j < ePts.length; j++) {
      if (predicate(segmentBox(shiftCoord(ePts[j - 1]!, plan), shiftCoord(ePts[j]!, plan)))) {
        return true;
      }
    }
  }
  return false;
}

/** Whether `candidate` stays clear of every other node, label and route after applying `plan`. */
function clearWithShift(
  data: LayoutData,
  edge: Edge,
  node: Node,
  label: Node | undefined,
  candidate: Candidate,
  plan: ShiftPlan
): boolean {
  const { pts, lBox } = shiftedCandidate(candidate, plan);
  if (hitsOtherNode(data, node, label, pts, lBox, plan)) return false;
  return !someEdgeSegment(data, edge, plan, (seg) => candidateHitsBox(pts, lBox, seg));
}

/** Whether `candidate` clears all nodes/other labels (and its own label clears all edges). */
function clearOfNodesAndLabelOfEdges(
  data: LayoutData,
  edge: Edge,
  node: Node,
  label: Node | undefined,
  candidate: Candidate,
  plan: ShiftPlan
): boolean {
  const { pts, lBox } = shiftedCandidate(candidate, plan);
  if (hitsOtherNode(data, node, label, pts, lBox, plan)) return false;
  if (!lBox) return true;
  return !someEdgeSegment(data, edge, plan, (seg) => boxesMeet(lBox, seg, CLEAR_BUFFER));
}

/** Distance needed to push `lBox` along `side` clear of `seg` by `CLEAR_BUFFER`. */
function clearancePast(side: Side, lBox: Box, seg: Box): number {
  switch (side) {
    case 'right':
      return seg.right + CLEAR_BUFFER - lBox.left;
    case 'left':
      return lBox.right - (seg.left - CLEAR_BUFFER);
    case 'bottom':
      return seg.bottom + CLEAR_BUFFER - lBox.top;
    case 'top':
      return lBox.bottom - (seg.top - CLEAR_BUFFER);
  }
}

/** Extra standoff needed so `candidate.labelBox` sits past any edge segment crossing it. */
function extraToClearLabel(
  data: LayoutData,
  edge: Edge,
  side: Side,
  candidate: Candidate,
  plan: ShiftPlan
): number {
  const { lBox } = shiftedCandidate(candidate, plan);
  if (!lBox) return 0;
  let extra = 0;
  someEdgeSegment(data, edge, plan, (seg) => {
    if (boxesMeet(lBox, seg, CLEAR_BUFFER)) {
      extra = Math.max(extra, clearancePast(side, lBox, seg));
    }
    return false;
  });
  return extra;
}

/** Records the side of `node` touched by point `p` into `bucket`. */
function recordSide(node: Node, p: Pt, bucket: Set<Side>): void {
  const side = sideAt(node, p);
  if (side) bucket.add(side);
}

/** Sides of `node` already used by non-loop edges vs already-routed self-loops. */
function usedSidesOf(
  data: LayoutData,
  edge: Edge,
  node: Node
): { byOther: Set<Side>; byLoop: Set<Side> } {
  const byOther = new Set<Side>();
  const byLoop = new Set<Side>();
  for (const e of data.edges) {
    if (e === edge || e.isLayoutOnly || !e.points?.length) continue;
    const bucket = e.start === e.end ? byLoop : byOther;
    if (e.start === node.id) recordSide(node, e.points[0]!, bucket);
    if (e.end === node.id) recordSide(node, e.points.at(-1)!, bucket);
  }
  return { byOther, byLoop };
}

/** Nested groups between `node` and its lane (innermost first), and the lane itself (if any). */
function ancestryOf(
  node: Node,
  byId: ReadonlyMap<string, Node>,
  laneModel: LaneModel
): { lane: Node | undefined; nested: Node[] } {
  if (node.isGroup && laneModel.isLane(node.id)) return { lane: undefined, nested: [] };
  const nested: Node[] = [];
  const seen = new Set<string>([node.id]);
  for (let p = node.parentId; p !== undefined && !seen.has(p); p = byId.get(p)?.parentId) {
    seen.add(p);
    const group = byId.get(p);
    if (!group?.isGroup) break;
    if (laneModel.isLane(group.id)) return { lane: group, nested };
    nested.push(group);
  }
  return { lane: undefined, nested };
}

interface Choice {
  side: Side;
  extraOut: number;
  nestLevel: number;
}

interface PickContext {
  data: LayoutData;
  edge: Edge;
  node: Node;
  label: Node | undefined;
  lane: Node | undefined;
  nestedDepth: number;
  stack: ReadonlyMap<string, StackEntry>;
}

/** Chooses the best side and nesting depth for `edge` on `node`. */
function pickSide(ctx: PickContext): Choice {
  const { data, edge, node, label, lane, nestedDepth, stack } = ctx;
  const sides = preferredSides(data.direction);
  const { byOther, byLoop } = usedSidesOf(data, edge, node);
  const stackOf = (side: Side): { extraOut: number; nestLevel: number } => {
    const entry = stack.get(`${node.id}\0${side}`);
    return entry
      ? { extraOut: entry.reach + STACK_GAP, nestLevel: entry.count }
      : { extraOut: 0, nestLevel: 0 };
  };
  const fits = (side: Side, extraOut: number, nestLevel: number): boolean => {
    const candidate = buildCandidate(node, side, label, extraOut, nestLevel);
    const plan = laneWidening(data.direction, lane, side, candidate.outerEdge, nestedDepth);
    return clearWithShift(data, edge, node, label, candidate, plan);
  };

  const fitsLabel = (side: Side, extraOut: number, nestLevel: number): Choice | undefined => {
    const candidate = buildCandidate(node, side, label, extraOut, nestLevel);
    const plan = laneWidening(data.direction, lane, side, candidate.outerEdge, nestedDepth);
    const bump = extraToClearLabel(data, edge, side, candidate, plan);
    const total = extraOut + bump;
    const next = bump > 0 ? buildCandidate(node, side, label, total, nestLevel) : candidate;
    const nextPlan = laneWidening(data.direction, lane, side, next.outerEdge, nestedDepth);
    return clearOfNodesAndLabelOfEdges(data, edge, node, label, next, nextPlan)
      ? { side, extraOut: total, nestLevel }
      : undefined;
  };

  for (const side of sides) {
    if (!byOther.has(side) && !byLoop.has(side) && fits(side, 0, 0)) {
      return { side, extraOut: 0, nestLevel: 0 };
    }
  }
  for (const side of sides) {
    if (!byOther.has(side) && byLoop.has(side)) {
      const s = stackOf(side);
      if (fits(side, s.extraOut, s.nestLevel)) return { side, ...s };
    }
  }
  for (const side of sides) {
    if (!byOther.has(side)) {
      const s = stackOf(side);
      const ok = fitsLabel(side, s.extraOut, s.nestLevel);
      if (ok) return ok;
    }
  }
  for (const side of sides) {
    if (!byOther.has(side)) return { side, ...stackOf(side) };
  }
  for (const side of sides) {
    const s = stackOf(side);
    if (fits(side, s.extraOut, s.nestLevel)) return { side, ...s };
  }
  return { side: sides[0]!, ...stackOf(sides[0]!) };
}

/** Gives every self-loop of `data` its route, placing its label and widening its lane as needed. */
export function routeSelfLoops(data: LayoutData): void {
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const laneModel = buildLaneModel(data.nodes);
  const stack = new Map<string, StackEntry>();
  for (const edge of data.edges) {
    if (edge.isLayoutOnly || edge.start !== edge.end) continue;
    const node = byId.get(edge.start);
    if (!node) continue;
    const label = edge.labelNodeId ? byId.get(edge.labelNodeId) : undefined;
    const { lane, nested } = ancestryOf(node, byId, laneModel);
    const { side, extraOut, nestLevel } = pickSide({
      data,
      edge,
      node,
      label,
      lane,
      nestedDepth: nested.length,
      stack,
    });
    let candidate = buildCandidate(node, side, label, extraOut, nestLevel);
    const plan = laneWidening(data.direction, lane, side, candidate.outerEdge, nested.length);
    if (plan.grow > 0 && lane) {
      widenLaneSide(data, lane, plan.axis, plan.laneSide, plan.grow);
      candidate = buildCandidate(node, side, label, extraOut, nestLevel);
    }
    edge.points = candidate.points;
    if (label && candidate.labelCenter) {
      label.x = candidate.labelCenter.x;
      label.y = candidate.labelCenter.y;
    }
    stack.set(`${node.id}\0${side}`, { reach: candidate.reach, count: nestLevel + 1 });
    let box = candidate.bounds;
    for (const group of nested) {
      growGroupToBox(data, group, box, LANE_MARGIN);
      box = rectOf(group);
    }
  }
}
