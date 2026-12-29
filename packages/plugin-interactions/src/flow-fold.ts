/**
 * What the fold toggle (`fold.ts`) needs to know about flowcharts (#5508): which subgraph a click
 * folds, how the click changes the text, and the `−` or `+` badge that shows a subgraph folds.
 */
import type { Scope } from './scope.ts';

/**
 * An id that can start an `id@{ … }` statement. A subgraph without an id has its title for one,
 * which can hold any character, or a word the lexer reads as a keyword (`class`, `1end`).
 */
const ID =
  /^(?!(?:.*[^A-Za-z_-])?(?:end|class|classDef|graph|flowchart|interpolate|linkStyle|style|subgraph|swimlane-beta|_(?:blank|self|top|parent))(?!\w))(?!.*--)[\p{L}\d_-]+$/u;
/**
 * A character outside the common scripts. The lexer knows only some of those letters, and its
 * table is too large to load here, so an id with one gets no toggle.
 */
const RARE =
  /[^\0-\u0377\u0386-\u0527\u05d0-\u05ea\u0620-\u06d3\u3041-\u30ff\u3400-\u4db5\u4e00-\u9fcb\uac00-\ud7a3]/u;

/** The subgraph `el` draws, and whether it is folded. One with a `click` keeps the author's. */
export function subgraphTarget(el: Element): { path: string; folded: boolean } | undefined {
  const path = el.getAttribute('data-id') ?? '';
  const own = (el.getAttribute('class') ?? '').split(' ');
  if (!el.getAttribute('data-ast')?.startsWith('s:') || own.includes('clickable')) return undefined;
  return ID.test(path) && !RARE.test(path)
    ? { path, folded: own.includes('collapsed') }
    : undefined;
}

const VIEW = /^\s*(\S+)@\{ view: (?:collapsed|expanded) \}\s*$/;

/**
 * `source` with `id@{ view: … }` as its last line, which wins over the statements above it. View
 * lines for `id` that already end the text are replaced, so clicks do not pile up lines.
 */
export function withView(source: string, id: string, view: 'collapsed' | 'expanded'): string {
  const lines = source.trimEnd().split('\n');
  let end = lines.length;
  while (end > 0 && VIEW.test(lines[end - 1]!)) end--;
  const views = lines.slice(end).filter((line) => VIEW.exec(line)![1] !== id);
  return [...lines.slice(0, end), ...views, `  ${id}@{ view: ${view} }`, ''].join('\n');
}

/** Adds the badge to the top right corner of the subgraph `el`, and a dashed border if folded. */
export function markSubgraph(scope: Scope, el: Element, folded: boolean): void {
  // A swimlane has a second one, for its title. The hand-drawn look has none, and no badge.
  const rects = [...el.children].filter((c) => c.tagName === 'rect') as SVGElement[];
  const box = rects[0];
  if (!box) return;
  const at = (name: string) => rects.map((rect) => Number(rect.getAttribute(name)));
  const badge = scope.doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  const sign = folded ? 'm-3.5,0h7m-3.5,-3.5v7' : 'm-3.5,0h7';
  const [cx, cy] = [at('x')[0]! + at('width')[0]!, Math.min(...at('y'))];
  badge.setAttribute('class', 'fold-badge');
  badge.setAttribute('d', `M${cx - 7},${cy}a7,7 0 1,0 14,0a7,7 0 1,0 -14,0M${cx},${cy}${sign}`);
  for (const name of ['fill', 'stroke']) badge.setAttribute(name, box.getAttribute(name) ?? '');
  badge.setAttribute('stroke-width', '1.5');
  el.appendChild(badge);
  scope.onTeardown(() => badge.remove());
  if (!folded) return;
  box.style.strokeDasharray = '4 3';
  scope.onTeardown(() => void (box.style.strokeDasharray = ''));
}
