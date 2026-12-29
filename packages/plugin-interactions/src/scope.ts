/**
 * Where one render's interactions bind (R-PLUG-9): the diagram roots inside the mount
 * element, and the groups of each element in one svg. Two diagrams on a page can use the same
 * element ids (`data-id` is the name as written), so nothing here looks outside one svg.
 */
import { decodeEntities } from '@mermaid-js/core/text';

/** One svg's binding: what each feature added, undone by `teardown`. */
export interface Scope {
  readonly svg: Element;
  readonly doc: Document;
  /**
   * The innermost matching groups per id. Without a filter, prefer a sequence participant's
   * top and bottom symbols over its labels (D906). If there are no groups and no filter,
   * use the outermost elements with that data-id.
   */
  anchors(ids: ReadonlySet<string>, accept?: (g: Element) => boolean): Map<string, Element[]>;
  /** Adds a listener that `teardown` removes. */
  listen(target: Element, type: string, fn: () => void): void;
  /** Runs `fn` on teardown (removing a menu, disconnecting an observer). */
  onTeardown(fn: () => void): void;
}

const isSvg = (n: Element): boolean => n.tagName.toLowerCase() === 'svg';

/**
 * The `[data-id]` elements of the diagram root `svg` itself: not those of a diagram embedded in
 * it (ADR-15), whose nested `<svg>` is its own scope with ids of its own.
 */
export function ownIds(svg: Element): Element[] {
  return [...svg.querySelectorAll('[data-id]')].filter((n) => {
    for (let p = n.parentElement; p !== null && p !== svg; p = p.parentElement)
      if (isSvg(p)) return false;
    return true;
  });
}

/** True when an ancestor of `n` below `top` is in `pool`. */
function inside(n: Element, pool: ReadonlySet<Element>, top: Element): boolean {
  for (let p = n.parentElement; p !== null && p !== top; p = p.parentElement)
    if (pool.has(p)) return true;
  return false;
}

function anchorGroups(nodes: Element[], accept?: (g: Element) => boolean): Element[] {
  const groups = nodes.filter((n) => n.tagName.toLowerCase() === 'g');
  if (accept) return groups.filter(accept);

  // HTML labels share the participant's data-id. Bind menus to both symbols (D906).
  const symbols = groups.filter((g) =>
    /(?:^|\s)actor-(?:top|bottom)(?:\s|$)/.test(g.getAttribute('class') ?? '')
  );
  return symbols.length > 0 ? symbols : groups;
}

/** The members of `nodes` that hold another member, below `top`. */
function holders(nodes: readonly Element[], top: Element): Set<Element> {
  const pool = new Set(nodes);
  const out = new Set<Element>();
  for (const n of nodes)
    for (let p = n.parentElement; p !== null && p !== top; p = p.parentElement)
      if (pool.has(p)) out.add(p);
  return out;
}

/** The `data-id` values of an svg string, in document order, decoded as the DOM reads them. */
function dataIds(svg: string): string[] {
  return [...svg.matchAll(/\sdata-id="([^"]*)"/g)].map(([, v]) => decodeEntities(v!));
}

/**
 * The diagram roots in `el` that show `svgText`: `el` itself when it is one, else the
 * outermost `svg` elements inside it. Prefer the render's root id to the element ids, since
 * separate diagrams can have identical contents. A host can rename a lone root before binding;
 * accept it when its element ids still match and the expected root is not embedded inside it.
 */
export function rootsFor(el: Element, svgText: string): Element[] {
  if (isSvg(el)) return [el];
  const all = [...el.querySelectorAll('svg')];
  const pool = new Set(all);
  const roots = all.filter((s) => !inside(s, pool, el));
  const id = /^<svg\b[^>]*?\sid="([^"]+)"/.exec(svgText)?.[1];
  if (id !== undefined) {
    const expected = decodeEntities(id);
    const matches = roots.filter((r) => r.getAttribute('id') === expected);
    if (matches.length === 1) return matches;
    if (roots.length !== 1 || all.some((r) => r.getAttribute('id') === expected)) return [];
  } else if (roots.length <= 1) {
    return roots;
  }
  const want = dataIds(svgText).join('\n');
  return roots.filter(
    (r) =>
      [...r.querySelectorAll('[data-id]')].map((n) => n.getAttribute('data-id')).join('\n') === want
  );
}

/** A scope for `svg`, and the function that undoes everything bound through it. */
export function createScope(svg: Element): { scope: Scope; teardown: () => void } {
  const undo: (() => void)[] = [];
  const scope: Scope = {
    svg,
    doc: svg.ownerDocument,
    anchors(ids, accept) {
      const found = new Map<string, Element[]>();
      for (const node of ownIds(svg)) {
        const id = node.getAttribute('data-id') ?? '';
        if (ids.has(id)) found.set(id, [...(found.get(id) ?? []), node]);
      }
      const out = new Map<string, Element[]>();
      for (const [id, nodes] of found) {
        const groups = anchorGroups(nodes, accept);
        if (groups.length > 0) {
          const covered = holders(groups, svg);
          out.set(
            id,
            groups.filter((n) => !covered.has(n))
          );
        } else if (accept === undefined) {
          const pool = new Set(nodes);
          out.set(
            id,
            nodes.filter((n) => !inside(n, pool, svg))
          );
        }
      }
      return out;
    },
    listen(target, type, fn) {
      target.addEventListener(type, fn, false);
      undo.push(() => target.removeEventListener(type, fn, false));
    },
    onTeardown(fn) {
      undo.push(fn);
    },
  };
  return {
    scope,
    teardown: () =>
      undo
        .splice(0)
        .reverse()
        .forEach((fn) => fn()),
  };
}
