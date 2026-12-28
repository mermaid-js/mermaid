// StateModel → LayoutGraph (DESIGN §6.1): measures every state, pseudo-state and note with the
// injected measurer before layout. Composites are titled groups, each concurrency region a
// title-less group in its composite (#140, `research/state-regions.md`), and a note is a node
// joined to its state by an edge. Every length comes from the unit profile (ADR-13, D77): the
// shared builder metrics, plus state's own shape table (D108, `metrics.ts`).
import { layoutNode, withConfigPins } from '@mermaid-js/shared/layout/pin';
import type { Dir, LayoutGraph, LayoutGroup } from '@mermaid-js/core/layout';
import { fromPx, pxProfile, type UnitProfile } from '@mermaid-js/core/layout';
import { graphSpacing, labelledEdge, sideways } from '@mermaid-js/shared/layout';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { styleCache } from '@mermaid-js/shared/svg/document';
import { textStyle, withLetterSpacing } from '@mermaid-js/shared/svg/graph';
import {
  layoutLabel,
  type FontKey,
  type LabelRole,
  type MeasuredLabel,
} from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import type { StateModel, StateNode, StateNote, StateTransition } from '../parser/index.ts';
import { configLengths, type ConfigLength } from '@mermaid-js/shared/config/readers';
import { curveResolver, curveRouting, type CurveKind } from '@mermaid-js/shared/svg/route';
import type { StateRenderContext } from './context.ts';
import { STATE_CURVE } from './curve.ts';
import { stateConfigDefaults } from '../generated/config-defaults.ts';
import { stateMetrics, type StateMetrics } from './metrics.ts';
import type { EmbeddedDiagram, EmbeddedText } from '@mermaid-js/core';
import { framedSize, embedTextSize } from '@mermaid-js/core/svg/framed';
import {
  groupTitlePositions,
  titleGroup,
  type GroupTitleReader,
} from '@mermaid-js/shared/config/group-title-position';
import {
  FOLDED_TYPE_SIZE,
  foldedCells,
  foldedSize,
  foldedTypeText,
} from '@mermaid-js/core/svg/folded';

/**
 * What a node is drawn as. `described`: a state with several description lines (v12
 * `rectWithTitle`), titled by the first.
 */
export type StateShape =
  | 'state'
  | 'described'
  | 'start'
  | 'end'
  | 'choice'
  | 'fork'
  | 'join'
  | 'note'
  /** An embedded diagram block (ADR-15): a frame, a title strip, the inner diagram. */
  | 'embed';

export interface StateNodeView {
  /** Layout node id: the state id, or the note's AST id (`note:<k>`). */
  id: string;
  ast: string;
  shape: StateShape;
  /** The label; a described state's title (its first description). */
  label: MeasuredLabel;
  /** A described state's description lines, below its title. */
  rows?: MeasuredLabel;
  w: number;
  h: number;
  /** The composite or region it sits in. */
  parent?: string;
  /** The direction its scope is laid out in (a crossing edge drops a group's own, as in v12). */
  flow: Dir;
  style: CheckedStyle;
  state?: StateNode;
  note?: StateNote;
  /** An embedded diagram block (ADR-15), drawn in its frame or folded (#670); absent otherwise. */
  block?: 'embed' | 'folded';
  /** An unfolded block: what it holds, `null` for a stand-in frame. */
  embed?: EmbeddedDiagram | null;
  embedText?: EmbeddedText;
  /** A folded block (#670): its inner type (empty when unknown) and that type's label. */
  fold?: { readonly type: string; readonly label: MeasuredLabel };
}

export interface StateGroupView {
  id: string;
  ast: string;
  /** A concurrency region (no title, no border of its own; T4 draws dividers between them). */
  region: boolean;
  /** A composite's title; empty for a region. */
  label: MeasuredLabel;
  parent?: string;
  /** Nesting depth (0 at the top). */
  depth: number;
  flow: Dir;
  style: CheckedStyle;
  state?: StateNode;
}

export interface StateEdgeView {
  /** Layout edge id: the transition's (`edge<n>`), or `<from>-<to>` for a note's. */
  id: string;
  ast: string;
  source: string;
  target: string;
  label: MeasuredLabel;
  /** A note's dashed connector (no arrowhead, no label). */
  note: boolean;
  transition?: StateTransition;
}

export interface StatePrepared {
  graph: LayoutGraph;
  /**
   * How the diagram's edges are drawn (D733): `state.curve`, else the global `curve`, else
   * `curved`, resolved once per render so `CURVE_UNKNOWN` warns once. A self-transition is
   * drawn `rounded` whatever it is.
   */
  curve: CurveKind;
  nodes: StateNodeView[];
  /** Composites and regions, outermost first. */
  groups: StateGroupView[];
  edges: StateEdgeView[];
  views: ReadonlyMap<string, StateNodeView | StateGroupView>;
  /** A composite's regions in declaration order, for each composite that has any. */
  regions: ReadonlyMap<string, readonly string[]>;
}

/** A label as written, and whether the parser found it a markdown string without its quotes. */
interface Text {
  readonly text: string;
  readonly markdown?: boolean;
}

/** Description `i` of `s`, marked when it was written as `state "`…`" as X` (#1368). */
const description = (s: StateNode, i: number): Text =>
  s.markdown?.includes(i)
    ? { text: s.descriptions[i]!, markdown: true }
    : { text: s.descriptions[i] ?? '' };

/**
 * The rows of a state with several descriptions, every one after the first, as one label: a
 * markdown string when it is one line written as one.
 */
const rowsText = (s: StateNode): Text =>
  s.descriptions.length === 2 ? description(s, 1) : { text: s.descriptions.slice(1).join('\n') };

/** The text a state is labelled with: its one description, else its id. */
const labelText = (s: StateNode): Text =>
  s.descriptions.length === 1 ? description(s, 0) : { text: s.id };

interface Measure {
  readonly units: UnitProfile;
  readonly sm: StateMetrics;
  readonly cells: boolean;
  /** A composite's title position (D899); text output keeps the title on the border and reads none. */
  readonly titleAt: GroupTitleReader;
  readonly font: FontKey;
  /** State label wrap width and least label width, in units. */
  readonly wrap: number;
  readonly minWidth: number;
  /**
   * A measured label, read by core's label handler (#1368): markdown only in a markdown string
   * (or everywhere with `markdownAlwaysOn`), with the render's warning for markdown outside one.
   */
  readonly label: (
    text: string | Text,
    style: CheckedStyle,
    max: number,
    role?: LabelRole,
    minWidth?: number
  ) => MeasuredLabel;
  readonly styleOf: (classes: readonly string[], own?: readonly string[]) => CheckedStyle;
  readonly embed: StateRenderContext['embed'];
  readonly embedText: StateRenderContext['embedText'];
  /** A folded block's type label (#670): small capitals, measured at their size. */
  readonly typeLabel: (type: string) => MeasuredLabel;
  readonly foldedType: StateRenderContext['foldedType'];
}

/**
 * Measures the model and builds the graph the layout engine gets. A transition to a composite
 * ends at its group; a note sits in its state's scope, on the asked side along the flow (the
 * engine has no same-rank constraint, so in a TB drawing `right of` puts it below the state and
 * `left of` above).
 */
export function prepareState(model: StateModel, ctx: StateRenderContext): StatePrepared {
  const units = ctx.units ?? pxProfile;
  const b = units.builder;
  const cfg = ctx.config.state ?? {};
  const length = configLengths('state', 'STATE_CONFIG_IGNORED', cfg, stateConfigDefaults, (w) =>
    ctx.warn(w)
  );
  const measure = (
    written: string | Text,
    style: CheckedStyle,
    max: number,
    role: LabelRole = 'node',
    minWidth?: number
  ): MeasuredLabel => {
    const { text, markdown } = typeof written === 'string' ? { text: written } : written;
    // A marked markdown string still holds its backticks: the handler takes it without them.
    const label = markdown ? text.trim().slice(1, -1) : text;
    const source = readLabel(label, { markdown: markdown === true }, ctx);
    const [f, bits] = textStyle(style, m.font);
    const labelMeasurer = m.cells ? ctx.measurer : withLetterSpacing(ctx.measurer, style, f.size);
    return layoutLabel(source.text, f, max, labelMeasurer, {
      ...source,
      style: bits,
      inline: ctx.inline,
      // v12's HTML labels kept a long word whole (#649); in cells it is split to fit its box.
      keepWords: units.id !== 'cell',
      role,
      minWidth,
    });
  };
  const m: Measure = {
    units,
    sm: stateMetrics(units),
    cells: units.id === 'cell',
    titleAt:
      units.id === 'cell'
        ? () => undefined
        : groupTitlePositions(ctx.config, { type: 'state', bottom: false }, (w) => ctx.warn(w)),
    font: {
      family: ctx.theme.value('fontFamily'),
      size: ctx.theme.number('fontSize'),
      weight: 400,
    },
    wrap: fromPx(units, length('wrappingWidth') ?? stateConfigDefaults.wrappingWidth!, 'x'),
    minWidth: fromPx(units, length('minNodeWidth') ?? stateConfigDefaults.minNodeWidth!, 'x'),
    label: measure,
    styleOf: styleCache(new Map(model.classes.map((c) => [c.id, c.styles])), (w) => ctx.warn(w)),
    embed: ctx.embed,
    embedText: ctx.embedText,
    typeLabel: (type) =>
      layoutLabel(
        foldedTypeText(type),
        { ...m.font, size: FOLDED_TYPE_SIZE },
        Infinity,
        ctx.measurer
      ),
    foldedType: ctx.foldedType,
  };

  const sc = scopes(model);
  const { regionsOf, groupAst, groupDir, parentOf, flowOf, depthOf, notes, transitions } = sc;

  // ---- views ------------------------------------------------------------------------------
  const views = new Map<string, StateNodeView | StateGroupView>();
  const nodes: StateNodeView[] = [];
  const groups: StateGroupView[] = [];
  const empty = m.label('', m.styleOf([]), 0);
  for (const s of model.states) {
    const style = m.styleOf(s.classes, s.styles);
    if (s.kind === 'composite') {
      const view: StateGroupView = {
        id: s.id,
        ast: s.ast,
        region: false,
        label: m.label(labelText(s), style, Infinity, 'group'),
        parent: parentOf(s.id),
        depth: depthOf(s.id),
        flow: flowOf(s.id),
        style,
        state: s,
      };
      groups.push(view);
      views.set(s.id, view);
      for (const r of regionsOf.get(s.id) ?? []) {
        const rv: StateGroupView = {
          id: r,
          ast: groupAst.get(r)!,
          region: true,
          label: empty,
          parent: s.id,
          depth: depthOf(r),
          flow: flowOf(r),
          style,
        };
        groups.push(rv);
        views.set(r, rv);
      }
      continue;
    }
    const parent = parentOf(s.id);
    const view = measureState(s, style, parent, flowOf(parent), m);
    nodes.push(view);
    views.set(s.id, view);
  }
  for (const { note } of notes) {
    const parent = parentOf(note.ast);
    const style = m.styleOf([]);
    const label = m.label(note.text, style, b.wrapWidth);
    const view: StateNodeView = {
      id: note.ast,
      ast: note.ast,
      shape: 'note',
      label,
      ...boxOf(label, m.sm.notePad, m),
      parent,
      flow: flowOf(parent),
      style,
      note,
    };
    nodes.push(view);
    views.set(view.id, view);
  }
  groups.sort((g, h) => g.depth - h.depth);

  const edges: StateEdgeView[] = [
    ...transitions.map(
      (t): StateEdgeView => ({
        id: t.id,
        ast: t.ast,
        source: t.from,
        target: t.to,
        label: m.label(t.label, m.styleOf([]), b.edgeWrap, 'edge'),
        note: false,
        transition: t,
      })
    ),
    ...notes.map(
      (n): StateEdgeView => ({
        id: n.id,
        ast: n.note.ast,
        source: n.from,
        target: n.to,
        label: empty,
        note: true,
      })
    ),
  ];
  const curve = curveResolver(ctx.config.curve, STATE_CURVE, (w) => ctx.warn(w))(cfg.curve);
  const graph = withConfigPins(
    layoutGraph(model, { nodes, groups, edges, curve }, regionsOf, groupDir, m, length),
    ctx.config,
    (w) => ctx.warn(w)
  );
  return { graph, curve, nodes, groups, edges, views, regions: regionsOf };
}

/** A note's node and the edge that joins it to its state. */
interface NoteEdge {
  note: StateNote;
  id: string;
  from: string;
  to: string;
}

/** Group membership, the drawn edges' ends, and the direction each scope is laid out in. */
function scopes(model: StateModel) {
  // ---- structure: groups, parents, edge ends --------------------------------------------
  const regionsOf = new Map<string, string[]>();
  const groupParent = new Map<string, string | undefined>();
  const groupDir = new Map<string, Dir | undefined>();
  const groupAst = new Map<string, string>();
  for (const s of model.states) {
    if (s.kind !== 'composite') continue;
    groupParent.set(s.id, s.parent);
    // v12's `getDir` gives a composite with no `direction` of its own TB (DEFAULT_NESTED_DOC_DIR).
    groupDir.set(s.id, s.dir ?? 'TB');
    groupAst.set(s.id, s.ast);
  }
  for (const r of model.regions) {
    if (!groupParent.has(r.parent)) continue;
    groupParent.set(r.id, r.parent);
    groupDir.set(r.id, r.dir);
    groupAst.set(r.id, r.ast);
    let list = regionsOf.get(r.parent);
    if (!list) regionsOf.set(r.parent, (list = []));
    list.push(r.id);
  }
  const inGroup = (p: string | undefined): string | undefined =>
    p !== undefined && groupParent.has(p) ? p : undefined;
  const nodeParent = new Map<string, string | undefined>();
  for (const s of model.states) if (s.kind !== 'composite') nodeParent.set(s.id, inGroup(s.parent));
  const parentOf = (id: string): string | undefined =>
    groupParent.has(id) ? inGroup(groupParent.get(id)) : nodeParent.get(id);
  const known = (id: string): boolean => groupParent.has(id) || nodeParent.has(id);

  // Notes: a node in its state's scope, joined by an edge from the state (`right of`) or to it.
  const notes: NoteEdge[] = [];
  for (const n of model.notes) {
    if (!known(n.target)) continue;
    nodeParent.set(n.ast, parentOf(n.target));
    const [from, to] = n.side === 'left' ? [n.ast, n.target] : [n.target, n.ast];
    notes.push({ note: n, id: `${from}-${to}`, from, to });
  }
  const transitions = model.transitions.filter((t) => known(t.from) && known(t.to));

  // The direction each scope is laid out in: a group an edge crosses inherits its parent's
  // (v12, core `inheritCrossedDirections`).
  const ancestors = (id: string): Set<string> => {
    const out = new Set<string>();
    for (let p = parentOf(id); p !== undefined && !out.has(p); p = parentOf(p)) out.add(p);
    return out;
  };
  const crossed = new Set<string>();
  for (const [s, t] of [
    ...transitions.map((e) => [e.from, e.to] as const),
    ...notes.map((e) => [e.from, e.to] as const),
  ]) {
    if (s === t) continue;
    const a = ancestors(s);
    const c = ancestors(t);
    for (const g of a) if (!c.has(g)) crossed.add(g);
    for (const g of c) if (!a.has(g)) crossed.add(g);
  }
  const flowMemo = new Map<string | undefined, Dir>();
  const flowOf = (scope: string | undefined): Dir => {
    const hit = flowMemo.get(scope);
    if (hit) return hit;
    let d: Dir = model.direction;
    if (scope !== undefined) {
      const own = groupDir.get(scope);
      d = own && !crossed.has(scope) ? own : flowOf(parentOf(scope));
    }
    flowMemo.set(scope, d);
    return d;
  };
  const depthOf = (id: string): number => ancestors(id).size;

  return { regionsOf, groupAst, groupDir, parentOf, flowOf, depthOf, notes, transitions };
}

/** A text box: the label and its padding (in cells, a border cell on each side too). */
function boxOf(
  label: MeasuredLabel,
  pad: { readonly x: number; readonly y: number },
  m: Measure,
  minWidth = 0
): { w: number; h: number } {
  if (m.cells) {
    return { w: label.width + 2 * (pad.x + 1), h: label.lines.length + 2 * (pad.y + 1) };
  }
  return { w: Math.max(label.width, minWidth) + 2 * pad.x, h: label.height + 2 * pad.y };
}

/** A folded block (#670): its title (or its id) and its inner type, in the folded shape. */
function folded(
  base: Pick<StateNodeView, 'id' | 'ast' | 'parent' | 'flow' | 'style' | 'state'>,
  s: StateNode,
  style: CheckedStyle,
  m: Measure
): StateNodeView {
  const label = m.label(s.title || s.id, style, Infinity);
  const type = m.foldedType?.(s.id) ?? '';
  const fold = { type, label: m.typeLabel(type) };
  // In cells: the title rows, a divider and the type row, padded in a border (a text-form box).
  const pad = m.units.builder.nodePad;
  const { width: w, height: h } = m.cells
    ? foldedCells({ width: label.width, rows: label.lines.length }, fold.label, pad)
    : foldedSize(label, fold.label, type.length);
  return { ...base, shape: 'embed', block: 'folded', label, fold, w, h };
}

/**
 * The width a plain state's box is widened to around its label, `undefined` for none (in cells,
 * or with no minimum). A whole-label provider is told it, so content sized against the label (an
 * HTML image at `width: 100%`) fills it, as in v12 (D930).
 */
const widenedTo = (m: Measure): number | undefined =>
  m.cells || m.minWidth <= 0 ? undefined : m.minWidth;

function measureEmbed(
  base: Pick<StateNodeView, 'id' | 'ast' | 'parent' | 'flow' | 'style' | 'state'>,
  s: StateNode,
  style: CheckedStyle,
  m: Measure
): StateNodeView {
  if (s.folded) return folded(base, s, style, m);
  // The title stays on one line: the strip is as wide as the inner diagram allows.
  const label = m.label(s.title ?? '', style, Infinity);
  if (m.cells) {
    const inner = m.embedText?.(s.id);
    const box = embedTextSize(
      inner ?? { text: '', columns: 0, rows: 0 },
      { width: label.width, rows: label.lines.length },
      m.units.builder.nodePad
    );
    return {
      ...base,
      shape: 'embed',
      block: 'embed',
      label,
      ...box,
      ...(inner && { embedText: inner }),
    };
  }
  const embed = m.embed?.(s.id) ?? null;
  const { width: w, height: h } = framedSize(embed, label);
  return { ...base, shape: 'embed', block: 'embed', label, embed, w, h };
}

function measureState(
  s: StateNode,
  style: CheckedStyle,
  parent: string | undefined,
  flow: Dir,
  m: Measure
): StateNodeView {
  const base = { id: s.id, ast: s.ast, parent, flow, style, state: s };
  const { sm } = m;
  if (m.cells && (s.kind === 'choice' || s.kind === 'fork' || s.kind === 'join')) {
    const label = m.label(`${s.kind} ${s.id}`, style, m.wrap);
    return { ...base, shape: s.kind, label, ...boxOf(label, sm.statePad, m, 0) };
  }
  switch (s.kind) {
    case 'start':
    case 'end':
      return { ...base, shape: s.kind, label: m.label('', style, 0), w: sm.pseudo, h: sm.pseudo };
    case 'choice':
      return { ...base, shape: 'choice', label: m.label('', style, 0), w: sm.choice, h: sm.choice };
    case 'fork':
    case 'join': {
      const [w, h] = sideways(flow) ? [sm.bar.short, sm.bar.long] : [sm.bar.long, sm.bar.short];
      return { ...base, shape: s.kind, label: m.label('', style, 0), w, h };
    }
    case 'embed':
      return measureEmbed(base, s, style, m);
    case 'plain':
    case 'composite':
      break;
  }
  if (s.descriptions.length > 1) {
    // v12 `rectWithTitle`: the first description as the title, a divider, then the other
    // description lines (v12 stateDb `label[0]` and `label.slice(1)`). The id is not drawn.
    // Both break only at a written `\n`, as v12's `createLabel` (infinite width) did (D731).
    const label = m.label(description(s, 0), style, Infinity);
    const rows = m.label(rowsText(s), style, Infinity);
    const wide = label.width > rows.width ? label : rows;
    const box = boxOf(wide, sm.statePad, m, m.cells ? 0 : m.minWidth);
    const tall = m.cells ? label.lines.length + rows.lines.length : label.height + rows.height;
    const h = tall + sm.descGap + (m.cells ? 2 * (sm.statePad.y + 1) : 2 * sm.statePad.y);
    return { ...base, shape: 'described', label, rows, w: box.w, h };
  }
  const least = widenedTo(m);
  const label = m.label(labelText(s), style, m.wrap, 'node', least);
  return {
    ...base,
    shape: 'state',
    label,
    ...boxOf(label, sm.statePad, m, least),
  };
}

/** The graph the layout engine gets, every length from the unit profile. */
function layoutGraph(
  model: StateModel,
  { nodes, groups, edges, curve }: Pick<StatePrepared, 'nodes' | 'groups' | 'edges' | 'curve'>,
  regionsOf: ReadonlyMap<string, readonly string[]>,
  groupDir: ReadonlyMap<string, Dir | undefined>,
  m: Measure,
  length: ConfigLength
): LayoutGraph {
  const { units } = m;
  const b = units.builder;
  const spacing = graphSpacing(units, model.direction, length);
  // Composites a reopening left holding plain children beside its regions (model `group()`).
  const mixed = new Set<string>();
  for (const x of [...nodes, ...groups.filter((g) => !g.region)])
    if (x.parent !== undefined && regionsOf.has(x.parent)) mixed.add(x.parent);
  // Document order, for `grid` (D879): a composite sits among its sibling states, as in v12, and
  // its regions follow it. Notes carry none, and come after.
  const order = new Map<string, number>();
  for (const st of model.states) {
    order.set(st.id, order.size);
    for (const r of regionsOf.get(st.id) ?? []) order.set(r, order.size);
  }
  const graph: LayoutGraph = {
    direction: model.direction,
    nodes: nodes.map((n) => {
      const node = layoutNode(
        n,
        // Round shapes take every edge at the middle of a side.
        n.shape === 'start' || n.shape === 'end' || n.shape === 'choice' ? 0 : undefined
      );
      const at = order.get(n.id);
      if (at !== undefined) node.order = at;
      return node;
    }),
    groups: groups.map((g): LayoutGroup => {
      const padding = groupPadding(g, regionsOf, mixed, b, units.grid !== undefined);
      const group = titleGroup({ id: g.id, padding }, g.label, m.titleAt);
      if (g.parent !== undefined) group.parent = g.parent;
      const at = order.get(g.id);
      if (at !== undefined) group.order = at;
      const d = groupDir.get(g.id);
      if (d) group.direction = d;
      return group;
    }),
    edges: edges.map((e) => labelledEdge(b, e.id, e.source, e.target, e.label)),
    ...spacing,
    diagramPadding: b.diagramPadding,
    // On the grid routes are always square (D78).
    routing: units.grid === undefined ? curveRouting(curve) : 'stepped',
    headRoom: b.headRoom,
    metrics: units.engine,
  };
  if (units.grid !== undefined) graph.grid = units.grid;
  return graph;
}

/**
 * A composite's padding holds its title; one split into regions leaves the rest of its padding
 * to the regions, so the region frames tile it and the dividers run border to border. A region
 * has no title. A composite that also holds plain children (`mixed`: an earlier opening put
 * states in it directly) keeps its padding, so those children do not touch its border.
 *
 * Above a titled composite's content is its title strip (D732): the title `titlePad / 2` below
 * the frame's top (`layoutState` seats it there), the strip line `titlePad / 4` below the title,
 * then `groupPad` to the first child, as on the other three sides. Regions start at the strip
 * line and bring their own `groupPad`. On the grid the title is on the border row and no strip
 * is drawn, so the padding there is `titlePad` alone.
 */
function groupPadding(
  g: StateGroupView,
  regionsOf: ReadonlyMap<string, readonly string[]>,
  mixed: ReadonlySet<string>,
  b: UnitProfile['builder'],
  grid: boolean
): LayoutGroup['padding'] {
  const split = !g.region && regionsOf.has(g.id) && !mixed.has(g.id);
  // Half of `titlePad` above the title, a quarter of it between the title and the strip line.
  const half = b.titlePad / 2;
  const strip = grid ? b.titlePad : half + half / 2 + (split ? 0 : b.groupPad);
  const top = g.label.height > 0 ? strip : b.groupPad;
  if (split) return { top, right: 0, bottom: 0, left: 0 };
  return { top, right: b.groupPad, bottom: b.groupPad, left: b.groupPad };
}
