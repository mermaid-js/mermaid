/**
 * The fold toggle (#1528, D796, D809, D811, D812): a click on a JSON diagram's summary row, or on
 * the stub of a folded fan-out item, adds or removes a `path@{ view: … }` line in the diagram text
 * and draws the diagram again (`MountContext.rerender`).
 *
 * What is clickable is read from the svg, as the diagram draws it: a row (`g.json-row`, its
 * `data-id` the path) that holds `.json-port` is open, and one that holds `.json-collapsed` is
 * folded; a box (`g.json-box`) that holds `.json-collapsed` and no row is a stub. Folding appends
 * `path@{ view: collapsed }`; unfolding removes the statements for the path, however spelled
 * (`["a"]`, `$.a`, quoted YAML), and, when none of them folded it or `json.collapseDepth` is set
 * (a row can also be folded by depth), appends `path@{ view: expanded }`, which keeps it open.
 * The text keeps one statement per path. The toggle is the integrator's: `interactions` is a
 * secure key of the plugin's config fragment, so diagram text can neither turn it on nor off.
 * Binds only the JSON diagram, and only where the adapter can draw again.
 */
import type { MountContext } from '@mermaid-js/core';
import { defineFeature, type AnyFeature } from './feature.ts';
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
  // A repeated key's later value (`data-ast` `d@2` beside `data-id` `d`) has no path of its
  // own: a path names the first of a repeated key (D793), so no statement can fold it alone.
  const ast = el.getAttribute('data-ast');
  if (ast && ast !== path) return undefined;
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

/** A path as the model writes it: `["a"].b` and `$.a.b` are `a.b` (D793). */
const plain = (path: string): string =>
  path
    .trim()
    .replace(/\["([A-Za-z_$][\w$]*)"\]/g, '.$1')
    .replace(/^\.|^\$\./, '');

/** A fold statement on a line of its own, YAML quotes and blanks allowed: the path and the view. */
const STATEMENT =
  /^[\t ]*(.+?)@\{[\t ]*["']?view["']?[\t ]*:[\t ]*["']?(collapsed|expanded)["']?[\t ]*\}[\t ]*(?:%%.*)?(?:\r?\n|$)/gm;

/**
 * The text with the fold of `path` flipped, as the file's comment says. Every statement that
 * names the path, however it is spelled, is dropped first, so the text keeps one line per path.
 */
export function toggled(
  source: string,
  path: string,
  folded: boolean,
  collapseDepth: boolean
): string {
  const removed: string[] = [];
  const stripped = source.replace(STATEMENT, (text, named: string, view: string) => {
    if (plain(named) !== plain(path)) return text;
    removed.push(view);
    return '';
  });
  const eol = source.includes('\r\n') ? '\r\n' : '\n';
  const add = (view: string): string =>
    `${stripped}${stripped === '' || stripped.endsWith('\n') ? '' : eol}${path}@{ view: ${view} }${eol}`;
  if (!folded) return add('collapsed');
  return removed.includes('collapsed') && !collapseDepth ? stripped : add('expanded');
}

/** Binds the toggle to every row and stub of the JSON diagram in `scope`. */
function bindFolds(scope: Scope, collapseDepth: boolean, mount: MountContext | undefined): void {
  if (mount === undefined) return;
  // What the clicks so far have made of the text and of each row, so that a click before the
  // drawing catches up sees the one before it; the draws run one after the other.
  let source = mount.source;
  let queue: Promise<unknown> = Promise.resolve();
  const now = new Map<string, boolean>();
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
      const folded = now.get(t.path) ?? t.folded;
      now.set(t.path, !folded);
      source = toggled(source, t.path, folded, collapseDepth);
      const text = source;
      queue = queue.then(() => mount.rerender(text)).catch(() => undefined);
    });
  }
}

/** The toggle: on for a JSON diagram unless `interactions.foldToggle` is false (D811). */
export const folds: AnyFeature = defineFeature<{
  readonly on: boolean;
  /** Whether `json.collapseDepth` is set: unfolding then writes `view: expanded`. */
  readonly collapseDepth: boolean;
}>({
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
