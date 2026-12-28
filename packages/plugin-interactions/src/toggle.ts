/**
 * What the fold toggles share (D833): how a click on a foldable element changes the diagram text
 * and draws the diagram again. `fold.ts` (JSON, YAML) and `flow-fold.ts` (flowchart) say which
 * elements fold and how the text changes.
 */
import type { MountContext } from '@mermaid-js/core';
import type { Scope } from './scope.ts';

export const classes = (el: Element): string[] => (el.getAttribute('class') ?? '').split(' ');

/** The descendants of `el` (an element's own children, depth first). */
export function below(el: Element): Element[] {
  return [...el.children].flatMap((c) => [c, ...below(c)]);
}

/** An element that folds or unfolds `id` when clicked, and whether `id` is folded now. */
export interface Toggle {
  readonly el: Element;
  readonly id: string;
  readonly folded: boolean;
}

/** Sets one inline style of `el`; teardown puts back what was there. */
export function setStyle(scope: Scope, el: Element, name: string, value: string): void {
  const style = (el as unknown as { style?: Record<string, string> }).style;
  if (!style) return;
  const before = style[name];
  style[name] = value;
  scope.onTeardown(() => void (style[name] = before ?? ''));
}

/**
 * Binds a click to every toggle. `edit` gives the text with `id` flipped: `folded` is its state
 * before the click, and `source` the text the clicks before this one made.
 */
export function bindToggles(
  scope: Scope,
  mount: MountContext,
  toggles: Iterable<Toggle>,
  edit: (source: string, id: string, folded: boolean) => string
): void {
  // What the clicks so far have made of the text and of each element, so that a click before the
  // drawing catches up sees the one before it; the draws run one after the other.
  let source = mount.source;
  let queue: Promise<unknown> = Promise.resolve();
  const now = new Map<string, boolean>();
  for (const { el, id, folded: drawn } of toggles) {
    setStyle(scope, el, 'cursor', 'pointer');
    scope.listen(el, 'click', () => {
      const folded = now.get(id) ?? drawn;
      now.set(id, !folded);
      source = edit(source, id, folded);
      const text = source;
      queue = queue.then(() => mount.rerender(text)).catch(() => undefined);
    });
  }
}
