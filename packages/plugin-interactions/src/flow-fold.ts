/**
 * What the fold toggle (`fold.ts`) needs to know about flowcharts (#5508): which subgraph a click
 * folds, how the click changes the text, and the `−` or `+` badge that shows a subgraph folds.
 */
import type { Scope } from './scope.ts';

/** An id that can start an `id@{ … }` statement. A subgraph's id may be its title, any text. */
const ID =
  /^(?!(?:end|class|classDef|style|linkStyle|subgraph|graph|flowchart)$)(?!.*--)[\p{L}\p{N}_-]+$/u;

/** The subgraph `el` draws, and whether it is folded. One with a `click` keeps the author's. */
export function subgraphTarget(el: Element): { path: string; folded: boolean } | undefined {
  const path = el.getAttribute('data-id') ?? '';
  const own = (el.getAttribute('class') ?? '').split(' ');
  if (!el.getAttribute('data-ast')?.startsWith('s:') || own.includes('clickable')) return undefined;
  return ID.test(path) ? { path, folded: own.includes('collapsed') } : undefined;
}

const VIEW = /^\s*(\S+)@\{ view: (?:collapsed|expanded) \}\s*$/;

/**
 * `source` with `id@{ view: … }` as its last line: the last statement for an id wins. It replaces
 * one for `id` among the view lines that end the text, so clicks do not pile up lines.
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
  const box = [...el.children].find((c) => c.tagName === 'rect') as SVGElement | undefined;
  if (!box) return;
  const [x, y, width] = ['x', 'y', 'width'].map((name) => Number(box.getAttribute(name)));
  const badge = scope.doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  const sign = folded ? 'm-3.5,0h7m-3.5,-3.5v7' : 'm-3.5,0h7';
  const [cx, cy] = [x! + width!, y!];
  badge.setAttribute('class', 'fold-badge');
  badge.setAttribute('d', `M${cx - 7},${cy}a7,7 0 1,0 14,0a7,7 0 1,0 -14,0M${cx},${cy}${sign}`);
  for (const name of ['fill', 'stroke']) badge.setAttribute(name, box.getAttribute(name) ?? '');
  badge.setAttribute('stroke-width', '1.5');
  el.appendChild(badge);
  if (folded) box.style.strokeDasharray = '4 3';
  scope.onTeardown(() => {
    badge.remove();
    box.style.strokeDasharray = '';
  });
}
