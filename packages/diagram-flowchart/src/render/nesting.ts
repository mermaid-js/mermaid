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

const EMPTY_MAP: ReadonlyMap<string, never> = new Map<string, never>();
const NO_COLLAPSE = (): boolean => false;
const ZERO = (): number => 0;

export function nesting(model: FlowModel, rootDir: Dir): Nesting {
  let subgraphs: ReadonlyMap<string, FlowModelSubgraph> = EMPTY_MAP;
  let sgParent: ReadonlyMap<string, string> = EMPTY_MAP;
  let collapsedInto: ReadonlyMap<string, string> = EMPTY_MAP;
  let parentOf: ReadonlyMap<string, string> = EMPTY_MAP;
  let isCollapsed: (id: string) => boolean = NO_COLLAPSE;
  let depthOf: (id: string) => number = ZERO;
  let flowDir: (id: string) => Dir = () => rootDir;
  let order: ReadonlyMap<string, number> = EMPTY_MAP;
  if (model.subgraphs.length > 0) {
    const map = new Map<string, FlowModelSubgraph>();
    let anyCollapsed = false;
    let anyDir = false;
    for (const sg of model.subgraphs) {
      map.set(sg.id, sg);
      if (sg.metadata?.view === 'collapsed') anyCollapsed = true;
      if (sg.dir !== undefined) anyDir = true;
    }
    subgraphs = map;
    sgParent = buildSgParent(model, map);
    if (anyCollapsed) {
      isCollapsed = (id) => map.get(id)?.metadata?.view === 'collapsed';
      collapsedInto = collapsed(model, map, sgParent, isCollapsed);
    }
    parentOf = buildParentOf(model, collapsedInto, map, sgParent, isCollapsed);
    depthOf = upward(parentOf, 0, (_p, above) => above + 1);
    if (anyDir)
      flowDir = upward<Dir>(parentOf, rootDir, (p, above) => dirOf(map.get(p)?.dir) ?? above);
    order = paletteOrder(model, sgParent);
  }
  return { subgraphs, sgParent, collapsedInto, parentOf, isCollapsed, depthOf, flowDir, order };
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
      if (!subgraphs.has(id)) continue;
      let cur: string | undefined = sg.id;
      while (cur !== undefined && cur !== id) cur = sgParent.get(cur);
      if (cur === undefined) sgParent.set(id, sg.id);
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
  collapsedInto: ReadonlyMap<string, string>,
  subgraphs: ReadonlyMap<string, FlowModelSubgraph>,
  sgParent: ReadonlyMap<string, string>,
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

/** Collapsed subgraphs (`id@{ view: collapsed }`) stand in for everything inside them. */
function collapsed(
  model: FlowModel,
  subgraphs: ReadonlyMap<string, FlowModelSubgraph>,
  sgParent: ReadonlyMap<string, string>,
  isCollapsed: (id: string) => boolean
): Map<string, string> {
  const into = new Map<string, string>();
  const outerOf = (id: string): string | undefined => {
    let outer = isCollapsed(id) ? id : undefined;
    for (let p = sgParent.get(id); p !== undefined; p = sgParent.get(p))
      if (isCollapsed(p)) outer = p;
    return outer;
  };
  for (const sg of model.subgraphs) {
    const outer = outerOf(sg.id);
    if (outer === undefined) continue;
    if (sg.id !== outer) into.set(sg.id, outer);
    for (const id of sg.nodes) {
      if (id === outer || (subgraphs.has(id) && sgParent.get(id) !== sg.id)) continue;
      into.set(id, outer);
    }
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
    let v = memo.get(id);
    if (v !== undefined) return v;
    const p0 = parents.get(id);
    if (p0 === undefined) return base;
    const chain = [id];
    let x = p0;
    while ((v = memo.get(x)) === undefined) {
      const p = parents.get(x);
      if (p === undefined) {
        v = base;
        break;
      }
      chain.push(x);
      x = p;
    }
    for (let i = chain.length - 1; i >= 0; i--) {
      const c = chain[i]!;
      memo.set(c, (v = step(parents.get(c)!, v)));
    }
    return v;
  };
}
