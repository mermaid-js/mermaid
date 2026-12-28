/**
 * Notes beside flowchart nodes and subgraphs (D966): each is a node of the graph with a `beside`
 * hint, tied to its target by a headless edge, so a layout that knows nothing of notes places it
 * in the rank before or after the target.
 */
import type { Dir, LayoutModel, LayoutModelNode, Side } from '@mermaid-js/core/layout';
import { layoutBeside } from '@mermaid-js/core/layout/beside';
import { layoutNode } from '@mermaid-js/shared/layout/pin';
import type { FlowModel, FlowNote } from '../parser/index.ts';
import type { FlowRenderContext } from './context.ts';
import type { Nesting } from './nesting.ts';
import type { EdgeView, Extend, NodeView, prepare, Prepared } from './prepare.ts';
import type { FlowLayout, layoutFlowchart, renderFlowchart } from './render.ts';

/** `id`, or `id#2`, `id#3`, … where it is taken. */
function freeId(id: string, taken: (id: string) => boolean): string {
  let free = id;
  for (let n = 2; taken(free); n++) free = `${id}#${n}`;
  return free;
}

/** Whether a note on `side` comes before its node where the flow runs along that side's axis. */
const comesFirst = (side: Side, flow: Dir): boolean =>
  ({ left: flow !== 'RL', right: flow === 'RL', top: flow !== 'BT', bottom: flow === 'BT' })[side];

/** The two ends of a note's edge, the one earlier in the flow first. */
const endsOf = (id: string, { target, side }: FlowNote, nest: Nesting): [string, string] =>
  comesFirst(side, nest.flowDir(target)) ? [id, target] : [target, id];

/** The node of a note, not measured yet. */
const noteView = (
  id: string,
  { ast, target }: FlowNote,
  nest: Nesting,
  { style, label }: Pick<NodeView, 'style' | 'label'>
): NodeView => ({
  id,
  ast,
  group: false,
  shape: 'rect',
  label,
  w: 0,
  h: 0,
  dy: 0,
  dx: 0,
  style,
  classes: [],
  parent: nest.parentOf.get(target),
  depth: nest.depthOf(target),
  note: target,
});

/** The dashed edge between a note and its target. */
const noteEdge = (
  id: string,
  note: string,
  ast: string,
  [source, target]: [string, string],
  look: Pick<EdgeView, 'style' | 'label' | 'curve'>
): EdgeView => ({
  edge: {
    id,
    ast,
    isUserDefinedId: false,
    start: source,
    end: target,
    type: 'arrow_open',
    stroke: 'dotted',
    text: '',
    labelType: 'text',
    classes: ['note-edge'],
  },
  id,
  source,
  target,
  ...look,
  start: 'none',
  end: 'none',
  note,
});

/** A node for every note whose target is drawn, and a headless edge between the two. */
const addNotes: Extend = ({ graph, views, nodes, edges }, model, nest, m, measureNode, curve) => {
  const notes = (model.notes ?? []).filter((n) => views.has(n.target));
  if (notes.length === 0) return;
  graph.beside = layoutBeside;
  const label = m.label('', false, m.font, 0);
  const box = { label, style: m.styleOf([]) };
  // The dashes of a state diagram's note line.
  const line = { label, style: m.styleOf([], ['stroke-dasharray:5']), curve: m.curveOf(curve) };
  const edgeIds = new Set(edges.map((e) => e.id));
  for (const note of notes) {
    const { ast, target, side } = note;
    const id = freeId(ast, (taken) => views.has(taken));
    const view = noteView(id, note, nest, box);
    // `minNodeWidth` is not for notes.
    measureNode(view, note.text, note.labelType === 'markdown', { ...m, minWidth: 0 });
    views.set(id, view);
    nodes.push(view);
    graph.nodes.push({ ...layoutNode(view), beside: { id: target, side } });
    const edgeId = freeId(`${id}-${target}`, (taken) => edgeIds.has(taken));
    edgeIds.add(edgeId);
    const ends = endsOf(id, note, nest);
    const heads = { source: false, target: false };
    graph.edges.push({ id: edgeId, source: ends[0], target: ends[1], minLen: 1, heads });
    edges.push(noteEdge(edgeId, id, ast, ends, line));
  }
};

/**
 * `layoutFlowchart` and `renderFlowchart` with the notes of the model. It takes them as
 * arguments: an import would split the chunk that every flowchart loads in two (R-PERF-1).
 */
export function notesDrawing(
  layoutBase: typeof layoutFlowchart,
  renderBase: typeof renderFlowchart,
  prepareBase: typeof prepare
): {
  layout: (model: FlowModel, ctx: FlowRenderContext) => FlowLayout;
  render: typeof renderFlowchart;
} {
  return {
    layout: (model, ctx) => layoutBase(model, ctx, addNotes),
    render(model, layout, ctx, w) {
      const flow = layout.flow ?? prepareBase(model, ctx, addNotes);
      const { theme } = ctx;
      const style = {
        shape: { fill: theme.color('noteBkgColor'), stroke: theme.outline('noteBorderColor') },
        text: { fill: theme.color('noteTextColor') },
      };
      const own = 'node flowchart-note';
      const nodes = flow.nodes.map((v) => (v.note === undefined ? v : { ...v, style, own }));
      const edges = flow.edges
        .filter((e) => e.note === undefined || !isNextTo(layout, flow, e.note))
        // The note itself carries the AST id of its statement.
        .map((e) =>
          e.note === undefined ? e : { ...e, edge: { ...e.edge, ast: undefined as never } }
        );
      renderBase(model, { ...layout, flow: { ...flow, nodes, edges } }, ctx, w);
    },
  };
}

/** The gap between two boxes in whole px, less than 0 where they overlap. */
function gapOf(a: LayoutModelNode, b: LayoutModelNode): number {
  const dx = Math.abs(a.x - b.x) - (a.width + b.width) / 2;
  const dy = Math.abs(a.y - b.y) - (a.height + b.height) / 2;
  return Math.round(Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) || Math.max(dx, dy));
}

/** Whether a box that `counts` accepts is at most `near` px from a note. */
function hasBoxWithin(
  near: number,
  note: LayoutModelNode,
  boxes: ReadonlyMap<string, LayoutModelNode>,
  counts: (id: string, gap: number) => boolean
): boolean {
  for (const [id, box] of boxes) {
    const gap = gapOf(note, box);
    if (gap <= near && counts(id, gap)) return true;
  }
  return false;
}

/** Whether nothing but its target, and other notes on it, is as near to a note (D966). */
function isNextTo(layout: LayoutModel, { views }: Prepared, id: string): boolean {
  const on = views.get(id)!.note!;
  const note = layout.nodes.get(id);
  const target = layout.nodes.get(on) ?? layout.groups.get(on);
  if (!note || !target) return false;
  const isOther = (other: string): boolean => (views.get(other)?.note ?? other) !== on;
  return isNearest(gapOf(note, target), note, layout, isOther);
}

/** Whether each box that `isOther` accepts is more than `near` px from a note. */
function isNearest(
  near: number,
  note: LayoutModelNode,
  { nodes, groups }: LayoutModel,
  isOther: (id: string) => boolean
): boolean {
  return (
    near >= 0 &&
    !hasBoxWithin(near, note, nodes, isOther) &&
    // A group that overlaps the note is one that the note is in.
    !hasBoxWithin(near, note, groups, (id, gap) => isOther(id) && gap >= 0)
  );
}
