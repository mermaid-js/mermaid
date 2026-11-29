/**
 * The fold toggle (#1528, D796, D809, D811, D812): a click on a JSON diagram's summary row, or on
 * the stub of a folded fan-out item, adds or removes a `path@{ view: … }` line in the diagram text
 * and draws the diagram again (`MountContext.rerender`).
 *
 * What is clickable is read from the svg, as the diagram draws it: a row (`g.json-row`, its
 * `data-id` the path) that holds `.json-port` is open, and one that holds `.json-collapsed` is
 * folded; a box (`g.json-box`) that holds `.json-collapsed` and no row is a stub. Folding appends
 * `path@{ view: collapsed }`; unfolding removes the `view: collapsed` lines that spell the path as
 * the svg does, and, when `json.collapseDepth` is set (a row can also be folded by depth),
 * appends `path@{ view: expanded }`, which keeps it open. The last statement for a path wins, so
 * a statement spelled another way is overruled the same way. Off with
 * `interactions.foldToggle: false`. Binds only the JSON diagram, and only where the adapter can draw again.
 */
import type { MountContext } from '@mermaid-js/core';
import { defineFeature } from './feature.ts';
import { ownIds, type Scope } from './scope.ts';

const classes = (el: Element): string[] => (el.getAttribute('class') ?? '').split(' ');

/** The descendants of `el` (an element's own children, depth first). */
function below(el: Element): Element[] {
  return [...el.children].flatMap((c) => [c, ...below(c)]);
}

const holds = (el: Element, cls: string): boolean =>
  below(el).some((c) => classes(c).includes(cls));

/** The path of an element that folds or unfolds when clicked, and whether it is folded now. */
function target(el: Element): { path: string; folded: boolean } | undefined {
  const path = el.getAttribute('data-id');
  if (path === null) return undefined;
  const own = classes(el);
  if (own.includes('json-row')) {
    if (holds(el, 'json-collapsed')) return { path, folded: true };
    return holds(el, 'json-port') ? { path, folded: false } : undefined;
  }
  // A stub is a box that is only its header and its marker (D812).
  if (own.includes('json-box') && holds(el, 'json-collapsed') && !holds(el, 'json-row'))
    return { path, folded: true };
  return undefined;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text with the fold of `path` flipped: see the file's comment. */
export function toggled(
  source: string,
  path: string,
  folded: boolean,
  collapseDepth: boolean
): string {
  const line = new RegExp(
    `^[\\t ]*${escape(path)}@\\{[\\t ]*view:[\\t ]*(?:collapsed|expanded)[\\t ]*\\}[\\t ]*(?:%%.*)?(?:\\r?\\n|$)`,
    'gm'
  );
  const removed: string[] = [];
  const stripped = source.replace(line, (text) => {
    removed.push(text);
    return '';
  });
  const add = (view: string): string =>
    `${stripped}${stripped.endsWith('\n') || stripped === '' ? '' : '\n'}${path}@{ view: ${view} }\n`;
  if (!folded) return add('collapsed');
  return removed.some((t) => t.includes('collapsed')) && !collapseDepth
    ? stripped
    : add('expanded');
}

interface FoldState {
  readonly on: boolean;
  readonly collapseDepth: boolean;
}

/** Binds the toggle to every row and stub of the JSON diagram in `scope`. */
function bindFolds(scope: Scope, collapseDepth: boolean, mount: MountContext | undefined): void {
  if (mount === undefined) return;
  for (const el of ownIds(scope.svg)) {
    const t = target(el);
    if (t === undefined) continue;
    const style = (el as unknown as { style?: Record<string, string> }).style;
    if (style) {
      const before = style.cursor;
      style.cursor = 'pointer';
      scope.onTeardown(() => void (style.cursor = before ?? ''));
    }
    scope.listen(el, 'click', () => {
      mount.rerender(toggled(mount.source, t.path, t.folded, collapseDepth)).catch(() => undefined);
    });
  }
}

export const folds = defineFeature<FoldState>({
  field: 'fold-toggle',
  start(ctx) {
    const config = ctx.config as {
      interactions?: { foldToggle?: unknown };
      json?: { collapseDepth?: unknown };
    };
    return {
      on: ctx.diagram === 'json' && config.interactions?.foldToggle !== false,
      collapseDepth: typeof config.json?.collapseDepth === 'number',
    };
  },
  collect: () => undefined,
  plan: ({ on, collapseDepth }) => ({
    key: on ? `fold:${collapseDepth}` : 'fold:off',
    bind: (scope, mount) => {
      if (on) bindFolds(scope, collapseDepth, mount);
    },
  }),
});
