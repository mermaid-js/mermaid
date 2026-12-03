// Subgraph nesting as v12's FlowDB.getData reads it: which subgraph holds what, which ones are
// collapsed, how deep each cluster sits, which direction a node flows in, and the palette
// order. Memberships that would make a subgraph its own ancestor are dropped (D872), so both
// `sgParent` and `parentOf` always form a forest.
import type { Dir } from '@mermaid-js/core/layout';
import type { FlowModel, FlowModelSubgraph } from '../parser/index.ts';

const DIRS: Readonly<Record<string, Dir>> = { TB: 'TB', TD: 'TB', BT: 'BT', LR: 'LR', RL: 'RL' };
export const dirOf = (d: string | undefined): Dir | undefined =>
  d ? DIRS[d.toUpperCase()] : undefined;

export interface Nesting {
  readonly subgraphs: ReadonlyMap<string, FlowModelSubgraph>;
  /** A subgraph's parent subgraph. */
  readonly sgParent: ReadonlyMap<string, string>;
  /** What a collapsed subgraph stands in for, mapped to it. */
  readonly collapsedInto: ReadonlyMap<string, string>;
  /** The subgraph a node or cluster is drawn in. */
  readonly parentOf: ReadonlyMap<string, string>;
  isCollapsed(id: string): boolean;
  /** How many clusters hold `id`. */
  depthOf(id: string): number;
  /** The direction `id` flows in: its nearest subgraph's own, else the diagram's. */
  flowDir(id: string): Dir;
  /** Each subgraph's place in source order (pre-order over the nesting forest). */
  readonly order: ReadonlyMap<string, number>;
}

export function nesting(model: FlowModel, rootDir: Dir): Nesting {
  const subgraphs = new Map<string, FlowModelSubgraph>();
  for (const sg of model.subgraphs) subgraphs.set(sg.id, sg);
  const sgParent = buildSgParent(model, subgraphs);
  const isCollapsed = (id: string): boolean => subgraphs.get(id)?.metadata?.view === 'collapsed';
  const collapsedInto = collapsed(model, subgraphs, sgParent, isCollapsed);
  const parentOf = buildParentOf(model, subgraphs, sgParent, collapsedInto, isCollapsed);
  const own = (p: string) => dirOf(subgraphs.get(p)?.dir);
  const depthOf = upward(parentOf, 0, (_p, above) => above + 1);
  const flowDir = upward<Dir>(parentOf, rootDir, (p, above) => own(p) ?? above);
  return {
    subgraphs,
    sgParent,
    collapsedInto,
    parentOf,
    isCollapsed,
    depthOf,
    flowDir,
    order: paletteOrder(model, sgParent),
  };
}

/** Subgraph-to-parent map, walked last-closed to first and skipping memberships that close a loop (D872). */
function buildSgParent(
  model: FlowModel,
  subgraphs: ReadonlyMap<string, FlowModelSubgraph>
): Map<string, string> {
  const sgParent = new Map<string, string>();
  for (let i = model.subgraphs.length - 1; i >= 0; i--) {
    const sg = model.subgraphs[i]!;
    for (const id of sg.nodes) {
      if (subgraphs.has(id) && !wouldCreateCycle(id, sg.id, sgParent)) sgParent.set(id, sg.id);
    }
  }
  return sgParent;
}

/**
 * Drawn parent for every cluster and vertex: subgraphs keep their `sgParent` (guaranteed acyclic
 * and consistent with `collapsedInto`), and non-subgraph vertices take the first visible expanded
 * subgraph that lists them.
 */
function buildParentOf(
  model: FlowModel,
  subgraphs: ReadonlyMap<string, FlowModelSubgraph>,
  sgParent: ReadonlyMap<string, string>,
  collapsedInto: ReadonlyMap<string, string>,
  isCollapsed: (id: string) => boolean
): Map<string, string> {
  const parentOf = new Map(sgParent);
  for (let i = model.subgraphs.length - 1; i >= 0; i--) {
    const sg = model.subgraphs[i]!;
    if (collapsedInto.has(sg.id) || isCollapsed(sg.id)) continue;
    for (const id of sg.nodes) {
      if (!subgraphs.has(id)) parentOf.set(id, sg.id);
    }
  }
  return parentOf;
}

/** True when `parent` is `child` itself or sits inside it, so `child -> parent` would close a loop. */
function wouldCreateCycle(
  child: string,
  parent: string,
  parents: ReadonlyMap<string, string>
): boolean {
  for (let cur: string | undefined = parent; cur !== undefined; cur = parents.get(cur)) {
    if (cur === child) return true;
  }
  return false;
}

/** Outermost collapsed subgraph at or above `id` in `sgParent`, or `undefined` if none. */
function outerCollapsed(
  id: string,
  sgParent: ReadonlyMap<string, string>,
  isCollapsed: (id: string) => boolean
): string | undefined {
  let outer = isCollapsed(id) ? id : undefined;
  for (let p = sgParent.get(id); p !== undefined; p = sgParent.get(p)) {
    if (isCollapsed(p)) outer = p;
  }
  return outer;
}

/** Maps every member owned by `sg` (other than `outer`) to its collapsed stand-in `outer`. */
function hideMembers(
  sg: FlowModelSubgraph,
  outer: string,
  subgraphs: ReadonlyMap<string, FlowModelSubgraph>,
  sgParent: ReadonlyMap<string, string>,
  into: Map<string, string>
): void {
  for (const id of sg.nodes) {
    if (id === outer) continue;
    if (subgraphs.has(id) && sgParent.get(id) !== sg.id) continue;
    into.set(id, outer);
  }
}

/** Collapsed subgraphs (`id@{ view: collapsed }`) stand in for everything inside them. */
function collapsed(
  model: FlowModel,
  subgraphs: ReadonlyMap<string, FlowModelSubgraph>,
  sgParent: ReadonlyMap<string, string>,
  isCollapsed: (id: string) => boolean
): Map<string, string> {
  const into = new Map<string, string>();
  for (const sg of model.subgraphs) {
    const outer = outerCollapsed(sg.id, sgParent, isCollapsed);
    if (outer === undefined) continue;
    if (sg.id !== outer) into.set(sg.id, outer);
    hideMembers(sg, outer, subgraphs, sgParent, into);
  }
  return into;
}

/**
 * Palette order follows the source. `model.subgraphs` is in closing order (a nested subgraph
 * lands before its parent), so walk the nesting forest pre-order like v12.
 */
function paletteOrder(
  model: FlowModel,
  sgParent: ReadonlyMap<string, string>
): Map<string, number> {
  const order = new Map<string, number>();
  const childrenOf = new Map<string, string[]>();
  for (const sg of model.subgraphs) {
    const p = sgParent.get(sg.id);
    if (p === undefined) continue;
    const list = childrenOf.get(p);
    if (list) list.push(sg.id);
    else childrenOf.set(p, [sg.id]);
  }
  const walk = (id: string): void => {
    if (order.has(id)) return;
    order.set(id, order.size);
    for (const c of childrenOf.get(id) ?? []) walk(c);
  };
  for (const sg of model.subgraphs) if (!sgParent.has(sg.id)) walk(sg.id);
  return order;
}

/**
 * `f(id)` = `base` at a root, else `step(parent, f(parent))`, memoised and without recursion.
 * Only for `parents` with no cycle. `T` excludes `undefined`, so no memoised value is one and
 * `memo.get` giving `undefined` is a miss. (Were one `undefined`, it would only be worked out
 * again, to the same value: the walk ends at a root, as `parents` has no cycle.)
 */
function upward<T extends NonNullable<unknown>>(
  parents: ReadonlyMap<string, string>,
  base: T,
  step: (parent: string, above: T) => T
): (id: string) => T {
  if (parents.size === 0) return () => base;
  const memo = new Map<string, T>();
  return (id) => {
    const chain: string[] = [];
    let x = id;
    let value = memo.get(x);
    while (value === undefined) {
      const p = parents.get(x);
      if (p === undefined) {
        value = base;
        memo.set(x, value);
        break;
      }
      chain.push(x);
      x = p;
      value = memo.get(x);
    }
    let v = value;
    for (let i = chain.length - 1; i >= 0; i--) {
      const c = chain[i]!;
      v = step(parents.get(c)!, v);
      memo.set(c, v);
    }
    return v;
  };
}
