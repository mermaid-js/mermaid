/**
 * Notes beside flowchart nodes and subgraphs (D966): each is a node of the graph with a `beside`
 * hint, tied to its target by a headless edge, so a layout that knows nothing of notes places it
 * in the rank before or after the target.
 */
import type { Dir, LayoutModel, LayoutModelNode, Side } from '@mermaid-js/core/layout';
import { layoutBeside } from '@mermaid-js/core/layout/beside';
import type { SvgWriter } from '@mermaid-js/core/svg';
import { layoutNode } from '@mermaid-js/shared/layout/pin';
import type { FlowModel } from '../parser/index.ts';
import type { FlowRenderContext } from './context.ts';
import { configCurve } from './curve.ts';
import { measureNode, prepare, type Extend, type NodeView, type Prepared } from './prepare.ts';
import { layoutFlowchart, renderFlowchart, type FlowLayout } from './render.ts';

/** `id`, or `id#2`, `id#3`, … where it is taken. */
function freeId(id: string, taken: (id: string) => boolean): string {
  let free = id;
  for (let n = 2; taken(free); n++) free = `${id}#${n}`;
  return free;
}

/** Whether a note on `side` comes before its node where the flow runs along that side's axis. */
const comesFirst = (side: Side, flow: Dir): boolean =>
  ({ left: flow !== 'RL', right: flow === 'RL', top: flow !== 'BT', bottom: flow === 'BT' })[side];

/** A node for every note whose target is drawn, and a headless edge between the two. */
const addNotes: Extend = ({ graph, views, nodes, edges }, model, nest, m) => {
  if (!model.notes?.length) return;
  graph.beside = layoutBeside;
  const style = m.styleOf([]);
  // The dashes of a state diagram's note line.
  const line = m.styleOf([], ['stroke-dasharray:5']);
  const label = m.label('', false, m.font, 0);
  const curve = m.curveOf(configCurve(model, m.ctx.config));
  const edgeIds = new Set(edges.map((e) => e.id));
  for (const { ast, target, side, text, labelType } of model.notes) {
    if (!views.has(target)) continue;
    const id = freeId(ast, (taken) => views.has(taken));
    const view: NodeView = {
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
    };
    // `minNodeWidth` is not for notes.
    measureNode(view, text, labelType === 'markdown', { ...m, minWidth: 0 });
    views.set(id, view);
    nodes.push(view);
    graph.nodes.push({ ...layoutNode(view), beside: { id: target, side } });
    const [source, end] = comesFirst(side, nest.flowDir(target)) ? [id, target] : [target, id];
    const edgeId = freeId(`${id}-${target}`, (taken) => edgeIds.has(taken));
    edgeIds.add(edgeId);
    const heads = { source: false, target: false };
    graph.edges.push({ id: edgeId, source, target: end, minLen: 1, heads });
    edges.push({
      edge: {
        id: edgeId,
        ast,
        isUserDefinedId: false,
        start: source,
        end,
        type: 'arrow_open',
        stroke: 'dotted',
        text: '',
        labelType: 'text',
        classes: ['note-edge'],
      },
      id: edgeId,
      source,
      target: end,
      label,
      style: line,
      start: 'none',
      end: 'none',
      curve,
      note: id,
    });
  }
};

/** `layoutFlowchart`, with the notes of `model`. */
export const layoutWithNotes = (model: FlowModel, ctx: FlowRenderContext): FlowLayout =>
  layoutFlowchart(model, ctx, addNotes);

/** `renderFlowchart`, with the notes of `model`. */
export function renderWithNotes(
  model: FlowModel,
  layout: FlowLayout,
  ctx: FlowRenderContext,
  w: SvgWriter
): void {
  const flow = layout.flow ?? prepare(model, ctx, addNotes);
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
  renderFlowchart(model, { ...layout, flow: { ...flow, nodes, edges } }, ctx, w);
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
function isNextTo({ nodes, groups }: LayoutModel, { views }: Prepared, id: string): boolean {
  const on = views.get(id)!.note!;
  const note = nodes.get(id);
  const target = nodes.get(on) ?? groups.get(on);
  if (!note || !target) return false;
  const near = gapOf(note, target);
  return (
    near >= 0 &&
    !hasBoxWithin(near, note, nodes, (other) => (views.get(other)?.note ?? other) !== on) &&
    // A group that overlaps the note is one that the note is in.
    !hasBoxWithin(near, note, groups, (other, gap) => other !== on && gap >= 0)
  );
}
