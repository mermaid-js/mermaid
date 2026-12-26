// Notes beside their node (`LayoutNode.beside`, D966). A note on a side across the flow takes no
// rank of its own: it leaves the graph, the room of its target grows to hold it, as it does for a
// self-loop, and it goes back next to the target once that is placed. Notes on one side are
// stacked along the flow. A note on a side along the flow stays in the graph as any node, its edge
// run the way that ranks it on its side.
import type {
  Dir,
  LayoutEdge,
  LayoutGraph,
  LayoutModel,
  LayoutModelEdge,
  LayoutModelNode,
  LayoutNode,
  RoutePoint,
} from '../types.ts';
import { pxProfile, type LayoutMetrics } from '../units.ts';
import type { CNode } from './compound.ts';
import { floorTo } from './grid-layout.ts';

/** The names of the two axes, and of a box's sizes along them, where the flow runs down or across. */
const DOWN = { across: 'x', along: 'y', wide: 'width', long: 'height' } as const;
const SIDEWAYS = { across: 'y', along: 'x', wide: 'height', long: 'width' } as const;
type Axes = typeof DOWN | typeof SIDEWAYS;

/** What the layered engine asks about the notes held out of its graph while it lays that out. */
export interface HeldNotes {
  /** Grows the room of each target. `index`: the place of each id among `nodes`. */
  reserve(nodes: readonly CNode[], index: ReadonlyMap<string, number>): void;
  /** Runs the ends of the route `points` of `e` on from the room of a target to its box. */
  reach(
    points: RoutePoint[],
    e: LayoutEdge,
    source: LayoutModelNode,
    target: LayoutModelNode
  ): void;
}

/**
 * `LayoutGraph.beside`: lays `graph` out with `run`, which lays out a graph without notes on a side
 * across the flow. `flowAt`: which way the graph flows at an id.
 */
export type LayoutBeside = (
  graph: LayoutGraph,
  flowAt: (id: string) => Dir,
  run: (graph: LayoutGraph & { notes: HeldNotes }) => LayoutModel
) => LayoutModel;

interface Held {
  note: LayoutNode;
  edge: LayoutEdge;
}

/** The notes on one target: those before it across the flow, and those after. */
interface Room {
  axes: Axes;
  stacks: readonly [Held[], Held[]];
}

interface Notes {
  /** The graph without the notes in `rooms`. */
  graph: LayoutGraph;
  /** By the target's id. */
  rooms: ReadonlyMap<string, Room>;
  /** The ids of the edges that run the other way in `graph`. */
  turned: ReadonlySet<string>;
}

/** Takes the notes on a side across the flow out of `graph`; `flowAt`: which way it flows at an id. */
function holdNotes(graph: LayoutGraph, flowAt: (id: string) => Dir): Notes {
  const edgesOf = new Map<string, LayoutEdge[]>();
  for (const n of graph.nodes) if (n.beside) edgesOf.set(n.id, []);
  for (const e of graph.edges) {
    edgesOf.get(e.source)?.push(e);
    edgesOf.get(e.target)?.push(e);
  }
  const rooms = new Map<string, Room>();
  const held = new Set<string>();
  const turned = new Set<string>();
  for (const note of graph.nodes) {
    const [edge, more] = edgesOf.get(note.id) ?? [];
    const { id: on, side } = note.beside ?? {};
    if (!edge || more || on === undefined || (edge.source !== on && edge.target !== on)) continue;
    // A note on a note would leave the graph with its target, and a label takes a rank.
    if (edgesOf.has(on) || edge.label) continue;
    const flow = flowAt(on);
    const axes = flow === 'TB' || flow === 'BT' ? DOWN : SIDEWAYS;
    const after = side === 'right' || side === 'bottom';
    if ((side === 'top' || side === 'bottom') === (axes === DOWN)) {
      const last = after === (flow === 'TB' || flow === 'LR');
      if (last !== (edge.target === note.id)) turned.add(edge.id);
      continue;
    }
    let room = rooms.get(on);
    if (!room) rooms.set(on, (room = { axes, stacks: [[], []] }));
    room.stacks[+after]!.push({ note, edge });
    held.add(note.id);
  }
  const nodes = graph.nodes.filter((n) => !held.has(n.id));
  const edges = graph.edges
    .filter((e) => !held.has(e.source) && !held.has(e.target))
    .map((e) => (turned.has(e.id) ? { ...e, source: e.target, target: e.source } : e));
  return { graph: { ...graph, nodes, edges, beside: undefined }, rooms, turned };
}

/** The same route from its other end. A point's axis is that of the run into it. */
function reversed(edge: LayoutModelEdge): LayoutModelEdge {
  const { points, ports } = edge;
  const back = [...points].reverse();
  return {
    ...edge,
    points: back.map((p, i) => ({ ...p, axis: back[Math.max(0, i - 1)]!.axis })),
    ports: { source: ports.target, target: ports.source },
  };
}

/** The length of a stack of notes along the flow. */
function lengthOf(axes: Axes, stack: readonly Held[], M: LayoutMetrics): number {
  return stack.reduce((sum, { note }) => sum + note[axes.long] + M.loopGap, -M.loopGap);
}

/** Grows the room kept round `c`, the target, to hold its notes. */
function reserveNotes(c: CNode, { axes, stacks }: Room, cell: number, M: LayoutMetrics): void {
  const [before, after] = stacks.map((stack) =>
    stack.reduce((most, { note }) => Math.max(most, note[axes.wide] + M.loop), 0)
  ) as [number, number];
  const [across, along, size, bias] =
    axes === DOWN
      ? (['loopW', 'loopH', 'h', 'biasX'] as const)
      : (['loopH', 'loopW', 'w', 'biasY'] as const);
  // On the grid both sides get the same room, so the target stays on whole cells.
  c[across] += cell > 0 ? 2 * Math.max(before, after) : before + after;
  if (cell === 0) c[bias] += (after - before) / 2;
  const least = Math.max(...stacks.map((stack) => lengthOf(axes, stack, M)));
  const round = c[along];
  // The size of a group is known only when its members are laid out.
  Object.defineProperty(c, along, {
    get(): number {
      const more = least - c[size];
      if (more <= round) return round;
      return cell > 0 && Math.round((more - round) / cell) % 2 !== 0 ? more + cell : more;
    },
  });
}

/** Runs a route that stops at the room of a target, short of its box `b`, on to the box. */
function reachTarget(
  points: RoutePoint[],
  end: 0 | 1,
  b: LayoutModelNode,
  room: Room | undefined
): void {
  if (!room) return;
  const { along, long } = room.axes;
  const p = points[end * (points.length - 1)]!;
  const off = p[along] - b[along];
  if (Math.abs(off) > b[long] / 2 + 1e-6)
    points.splice(end * points.length, 0, {
      ...p,
      [along]: b[along] + (Math.sign(off) * b[long]) / 2,
    });
}

/** Puts the notes back next to their targets, each with its edge. */
function putNotes(notes: Notes, laid: LayoutModel, cell: number, M: LayoutMetrics): void {
  for (const id of notes.turned) laid.edges.set(id, reversed(laid.edges.get(id)!));
  const loops = notes.graph.edges.filter((e) => e.source === e.target);
  const endsOn = new Map<string, RoutePoint[]>([...notes.rooms.keys()].map((id) => [id, []]));
  for (const e of notes.graph.edges) {
    const { points } = laid.edges.get(e.id)!;
    endsOn.get(e.source)?.push(points[0]!);
    endsOn.get(e.target)?.push(points.at(-1)!);
  }
  for (const [on, room] of notes.rooms) {
    const target = (laid.nodes.get(on) ?? laid.groups.get(on))!;
    const boxes = loops
      .filter((e) => e.source === on)
      .map((e) => loopBox(e, laid.edges.get(e.id)!, room.axes, cell));
    const { across, along, wide } = room.axes;
    const half = target[wide] / 2;
    room.stacks.forEach((stack, i) => {
      const sign = i === 0 ? -1 : 1;
      const reach = (b: LoopBox) => (sign < 0 ? target[across] - b.from : b.to - target[across]);
      const own = boxes.filter((b) => reach(b) > half + cell / 2);
      const near = Math.max(half, ...own.map(reach)) + M.loop;
      const border = target[across] + sign * (half + cell / 2);
      const ends = endsOn
        .get(on)!
        .filter((p) => Math.abs(p[across] - border) < 1e-6)
        .map((p): Span => [p[along], p[along]]);
      putStack(
        laid,
        target,
        stack,
        { axes: room.axes, near: sign * near, loops: own, ends },
        cell,
        M
      );
    });
  }
}

type Span = [number, number];

/** What a self-loop takes with its label across the flow and along it. */
interface LoopBox {
  from: number;
  to: number;
  along: Span;
}

function loopBox(e: LayoutEdge, m: LayoutModelEdge, axes: Axes, cell: number): LoopBox {
  const { across, along, wide, long } = axes;
  const xs = m.points.flatMap((p) => [p[across] - cell / 2, p[across] + cell / 2]);
  const ys = m.points.map((p) => p[along]);
  if (m.label && e.label) {
    xs.push(m.label[across] - e.label[wide] / 2, m.label[across] + e.label[wide] / 2);
    // From the middle of its first cell to that of its last, as lines run.
    const half = (e.label[long] - cell) / 2;
    ys.push(m.label[along] - half, m.label[along] + half);
  }
  return {
    from: Math.min(...xs),
    to: Math.max(...xs),
    along: [Math.min(...ys), Math.max(...ys)],
  };
}

/** One side of a target: how far out its notes start, its loops, and where edges end on it. */
interface Border {
  axes: Axes;
  near: number;
  loops: readonly LoopBox[];
  ends: Span[];
}

/** Places one stack of notes on one side of its target. */
function putStack(
  laid: LayoutModel,
  target: LayoutModelNode,
  stack: readonly Held[],
  border: Border,
  cell: number,
  M: LayoutMetrics
): void {
  const { axes, near } = border;
  const { across, along, wide, long } = axes;
  const slack = (target[long] - lengthOf(axes, stack, M)) / 2;
  let at = target[along] - target[long] / 2 + (cell > 0 ? floorTo(slack, cell) : slack);
  for (const { note, edge } of stack) {
    const { width, height } = note;
    const placed = {
      width,
      height,
      [across]: target[across] + near + (Math.sign(near) * note[wide]) / 2,
      [along]: at + note[long] / 2,
    } as unknown as LayoutModelNode;
    laid.nodes.set(note.id, placed);
    laid.edges.set(edge.id, tie(target, placed, edge.target === note.id, border, cell, M));
    at += note[long] + M.loopGap;
  }
}

/** The place nearest `at` within `span`, at least `gap` off everything in `taken`, if there is one. */
function freePlace(at: number, [lo, hi]: Span, taken: Span[], gap: number): number | undefined {
  const free = (q: number) =>
    q >= lo && q <= hi && taken.every(([a, b]) => q <= a - gap || q >= b + gap);
  const places = [at, ...taken.flatMap(([a, b]) => [a - gap, b + gap])];
  return places.sort((p, q) => Math.abs(p - at) - Math.abs(q - at)).find(free);
}

/** The edge between a target and a note next to it: straight where the two are level somewhere. */
function tie(
  target: LayoutModelNode,
  note: LayoutModelNode,
  outward: boolean,
  { axes, loops, ends }: Border,
  cell: number,
  M: LayoutMetrics
): LayoutModelEdge {
  const { across, along, wide, long } = axes;
  const sign = Math.sign(note[across] - target[across]);
  // Where an edge may end on a side: off the corners, and in the middle of a cell on the grid.
  const inset = Math.max(cell, M.levelTouch) + cell / 2;
  const span = (b: LayoutModelNode): Span => {
    const half = Math.max(0, b[long] / 2 - inset);
    return [b[along] - half, b[along] + half];
  };
  const own = span(target);
  const other = span(note);
  const lo = Math.max(own[0], other[0]);
  const hi = Math.min(own[1], other[1]);
  const middle = lo + (cell > 0 ? floorTo((hi - lo) / 2, cell) : (hi - lo) / 2);
  const nearest = Math.min(own[1], Math.max(own[0], middle));
  const gap = cell > 0 ? cell : M.levelTouch;
  // Level with the note and clear of the loops, else clear of them, else of where they end.
  const clear = [...ends, ...loops.map((b) => b.along)];
  const from =
    freePlace(middle, [lo, hi], clear, gap) ??
    freePlace(nearest, own, clear, gap) ??
    freePlace(nearest, own, ends, gap) ??
    nearest;
  const to = Math.min(other[1], Math.max(other[0], from));
  // On the grid two edges never end in one cell.
  if (cell > 0) ends.push([from, from]);
  const start = target[across] + (sign * (target[wide] + cell)) / 2;
  const end = note[across] - (sign * (note[wide] + cell)) / 2;
  const axis = axes === DOWN ? 'h' : 'v';
  const point = (x: number, y: number, run: 'h' | 'v' = axis) =>
    ({ [across]: x, [along]: y, axis: run }) as unknown as RoutePoint;
  const points = [point(start, from)];
  if (from !== to) {
    const turn = note[across] - (sign * (note[wide] + M.loop)) / 2;
    points.push(point(turn, from), point(turn, to, axis === 'h' ? 'v' : 'h'));
  }
  points.push(point(end, to));
  const [first, last] = axes === DOWN ? (['left', 'right'] as const) : (['top', 'bottom'] as const);
  const ports = sign > 0 ? { source: last, target: first } : { source: first, target: last };
  return outward ? { points, ports } : reversed({ points, ports });
}

/** Checks the target of each note: a node or group of the graph with the same parent. */
function checkTargets({ nodes, groups }: LayoutGraph): void {
  const parents = new Map([...nodes, ...groups].map((n) => [n.id, n.parent]));
  for (const { id, beside, parent } of nodes) {
    if (!beside) continue;
    if (!parents.has(beside.id))
      throw new Error(`layout: node '${id}' is beside unknown node '${beside.id}'`);
    if (parents.get(beside.id) !== parent)
      throw new Error(`layout: node '${id}' is beside '${beside.id}' of another group`);
  }
}

/** Places the nodes with a `beside` (`LayoutGraph.beside`). */
export const layoutBeside: LayoutBeside = (graph, flowAt, run) => {
  checkTargets(graph);
  const notes = holdNotes(graph, flowAt);
  const { rooms } = notes;
  const cell = graph.grid ?? 0;
  const M = graph.metrics ?? pxProfile.engine;
  const laid = run({
    ...notes.graph,
    notes: {
      reserve: (nodes, index) =>
        rooms.forEach((room, id) => reserveNotes(nodes[index.get(id)!]!, room, cell, M)),
      reach: (points, e, source, target) => {
        reachTarget(points, 0, source, rooms.get(e.source));
        reachTarget(points, 1, target, rooms.get(e.target));
      },
    },
  });
  putNotes(notes, laid, cell, M);
  return laid;
};
