/**
 * The fold toggle of flowcharts (mermaid-js/mermaid#5508, ADR-15): a click on a folded subgraph
 * or embedded `mermaid` block opens it, and a click on an open one's badge or title (or a block's
 * frame) folds it. `badge.ts` draws the badge. As with the JSON toggle (`fold.ts`, D833), the click changes the `id@{ view: … }`
 * statements in the diagram text and draws the diagram again, so the text always says what is
 * drawn.
 *
 * The statements are read from the AST, whose ranges point into the text. Folding appends
 * `id@{ view: collapsed }`. Unfolding removes a statement that says only that and stands alone on
 * a line outside every subgraph (inside one it also makes `id` a member), and writes `expanded`
 * over `collapsed` in any other. An id with a `click` statement keeps the author's click.
 */
import type { MountContext } from '@mermaid-js/core';
import type { AstNode, Range } from '@mermaid-js/core/parser-kit';
import { decorate, type Foldable } from './badge.ts';
import { defineFeature, type AnyFeature } from './feature.ts';
import { ownIds, type Scope } from './scope.ts';
import { below, bindToggles, classes, setStyle } from './toggle.ts';

/** One `id@{ … }` in the text. */
export interface DataStatement {
  readonly id: string;
  /** From the id to the closing brace. */
  readonly range: Range;
  /** The `@{ … }`. */
  readonly data: Range;
  /** True when it is a whole statement outside every subgraph. */
  readonly alone: boolean;
}

export interface FlowFolds {
  readonly on: boolean;
  readonly statements: DataStatement[];
  /** Ids a `click` statement names. */
  readonly clicked: Set<string>;
  /** What each subgraph holds: nodes, blocks and subgraphs. */
  readonly members: Map<string, string[]>;
  /** Every id some subgraph holds. */
  readonly held: Set<string>;
}

/** The flowchart AST's fields this reads. */
type FlowNode = AstNode & {
  readonly name?: string;
  readonly dataRange?: Range;
  readonly refs?: readonly string[];
  readonly children?: readonly AstNode[];
};

/** The data statements among `children`, the nodes of one statement or block. */
function dataOf(children: readonly FlowNode[], inSubgraph: boolean): DataStatement[] {
  const alone = !inSubgraph && children.length === 1;
  return children.flatMap(({ type, name, range, dataRange }) =>
    type === 'Node' && name !== undefined && dataRange
      ? [{ id: name, range, data: dataRange, alone }]
      : []
  );
}

function read(node: FlowNode, acc: FlowFolds, inSubgraph: boolean): void {
  if (node.type === 'Click') node.refs?.forEach((id) => acc.clicked.add(id));
  const children = (node.children ?? []) as readonly FlowNode[];
  acc.statements.push(...dataOf(children, inSubgraph));
  for (const child of children) read(child, acc, inSubgraph || child.type === 'Subgraph');
  // After its children, as the diagram's model does: an inner subgraph lists its members first.
  if (node.type === 'Subgraph' && node.name !== undefined) keep(node.name, listed(node), acc);
}

/** The ids the statements of `node` name, without those inside a nested subgraph. */
function listed(node: FlowNode): string[] {
  return ((node.children ?? []) as readonly FlowNode[]).flatMap((child) => {
    const named = child.type === 'Node' || child.type === 'Embed' || child.type === 'Subgraph';
    return [
      ...(named && child.name !== undefined ? [child.name] : []),
      ...(child.type === 'Subgraph' ? [] : listed(child)),
    ];
  });
}

/** Gives `ids` to `subgraph`; an id belongs to the first subgraph that lists it. */
function keep(subgraph: string, ids: readonly string[], { members, held }: FlowFolds): void {
  const own = [...new Set(ids)].filter((id) => id !== subgraph && !held.has(id));
  for (const id of own) held.add(id);
  members.set(subgraph, [...(members.get(subgraph) ?? []), ...own]);
}

/** How many nodes and blocks `id` holds, those of nested subgraphs included. */
function countOf(members: FlowFolds['members'], id: string, seen = new Set<string>()): number {
  if (seen.has(id)) return 0;
  seen.add(id);
  const inside = members.get(id);
  return inside ? inside.reduce((n, m) => n + countOf(members, m, seen), 0) : 1;
}

/** Data that holds nothing but the view. */
const VIEW_ONLY = /^@\{\s*(["']?)view\1\s*:\s*(["']?)(?:collapsed|expanded)\2\s*\}$/;

/** `view: collapsed` among other keys; a quoted string is matched whole, so it is passed over. */
const COLLAPSED =
  /(?<![\w-])(["']?)view\1(\s*:\s*)(["']?)collapsed\3(?![\w-])|"(?:[^"\\]|\\.)*"|'[^']*'/g;

/** The whole line of `range` when nothing else but a `;` is on it, line break included. */
function ownLine(source: string, { start, end }: Range): Range | undefined {
  const before = /(?:^|[\r\n])([\t ]*)$/.exec(source.slice(0, start));
  const after = /^[\t ]*;?[\t ]*(?:\r?\n|$)/.exec(source.slice(end));
  if (!before || !after) return undefined;
  return { start: start - before[1]!.length, end: end + after[0].length };
}

/** What unfolding does to one statement: the range it replaces, and with what. */
function unfolded(source: string, { range, data, alone }: DataStatement): [Range, string] {
  const text = source.slice(data.start, data.end);
  const line = alone && VIEW_ONLY.test(text) ? ownLine(source, range) : undefined;
  if (line) return [line, ''];
  const open = (whole: string, q?: string, colon?: string, v?: string): string =>
    colon === undefined ? whole : `${q}view${q}${colon}${v}expanded${v}`;
  return [data, text.replace(COLLAPSED, open)];
}

/** `text` with `id@{ view: collapsed }` lines added, indented as its last line with text. */
function appendFolds(text: string, ids: readonly string[], eol: string): string {
  if (ids.length === 0) return text;
  const indent = /(?:^|\n)([\t ]*)\S[^\n]*\s*$/.exec(text)?.[1] ?? '';
  const lines = ids.map((id) => `${indent}${id}@{ view: collapsed }${eol}`);
  return `${text}${text.endsWith('\n') ? '' : eol}${lines.join('')}`;
}

/** The text without the folds of `ids`, and with every id of `folded` folded at its end. */
export function withFolds(
  source: string,
  statements: readonly DataStatement[],
  ids: ReadonlySet<string>,
  folded: readonly string[]
): string {
  let out = '';
  let at = 0;
  for (const statement of statements) {
    if (!ids.has(statement.id)) continue;
    const [cut, text] = unfolded(source, statement);
    out += source.slice(at, cut.start) + text;
    at = cut.end;
  }
  return appendFolds(out + source.slice(at), folded, source.includes('\r\n') ? '\r\n' : '\n');
}

/** Words the flowchart lexer does not read as an id. */
const RESERVED =
  /^(?:end|subgraph|graph|flowchart|style|linkStyle|classDef|class|click|default|interpolate|direction|href|call|mermaid)$/i;

/**
 * Whether `id@{ … }` can be written: a subgraph with no id has its title for one, which may hold
 * any character. Stricter than the lexer, so a fold never writes text that does not parse.
 */
const writable = (id: string): boolean =>
  id.split(/[-.]/).every((part) => /^[\p{L}\p{N}_]+$/u.test(part)) && !RESERVED.test(id);

/** What to click to fold an open subgraph or block: its title, and a block's frame. */
function handles(el: Element, own: readonly string[]): Element[] {
  if (own.includes('cluster'))
    return below(el).filter((c) =>
      classes(c).some((name) => name === 'cluster-label' || name === 'swimlane-title')
    );
  return [...el.children].filter(
    (c) => !classes(c).some((name) => name === 'embedded' || name === 'embed-panel')
  );
}

function boxesOf(svg: Element, { clicked, members }: FlowFolds): Foldable[] {
  return ownIds(svg).flatMap((group): Foldable[] => {
    const id = group.getAttribute('data-id') ?? '';
    const own = classes(group);
    // `data-ast` is absent on the lane a swimlane layout adds itself.
    if (clicked.has(id) || group.getAttribute('data-ast') === null) return [];
    if (!own.includes('cluster') && !own.includes('embed')) return [];
    if (own.includes('collapsed') || own.includes('folded')) {
      const count = members.has(id) ? { count: countOf(members, id) } : {};
      return [{ group, id, folded: true, handles: [group], ...count }];
    }
    return writable(id) ? [{ group, id, folded: false, handles: handles(group, own) }] : [];
  });
}

function bindFlowFolds(scope: Scope, folds: FlowFolds, mount: MountContext): void {
  // The ranges point into the text as drawn, so each click edits that text by all clicks so far.
  const clicks = new Map<string, boolean>();
  const toggles = boxesOf(scope.svg, folds).flatMap((at) => decorate(scope, at));
  // A folded block's box has no fill: its whole area takes the click, not only its lines.
  for (const { el, folded } of toggles) if (folded) setStyle(scope, el, 'pointerEvents', 'all');
  bindToggles(scope, mount, toggles, (_, id, folded) => {
    clicks.set(id, !folded);
    const now = [...clicks].filter(([, fold]) => fold).map(([name]) => name);
    return withFolds(mount.source, folds.statements, new Set(clicks.keys()), now);
  });
}

/** The toggle: on for a flowchart unless `interactions.foldToggle` is false. */
export const flowFolds: AnyFeature = defineFeature<FlowFolds>({
  start(ctx) {
    const config = ctx.config as { interactions?: { foldToggle?: unknown } };
    return {
      on: ctx.diagram === 'flowchart' && config.interactions?.foldToggle !== false,
      statements: [],
      clicked: new Set(),
      members: new Map(),
      held: new Set(),
    };
  },
  read(ast, acc) {
    if (acc.on) read(ast as FlowNode, acc, false);
  },
  plan: (folds) => ({
    // What it binds follows from the text, which is part of the plugin's key.
    key: folds.on ? 'flow-fold' : 'flow-fold:off',
    bind: (scope, mount) => {
      if (folds.on && mount !== undefined) bindFlowFolds(scope, folds, mount);
    },
  }),
});
