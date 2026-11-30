/**
 * What `classDef`, `class`, `style` and `path@{ view: collapsed }` collect (#1525, #1527, D793). The statements may stand before
 * the JSON value as well as after it, so a path is resolved only once the value is read: each
 * path names the value whose path it is, the first of a repeated key. A path that names nothing
 * is the warning `JSON_PATH_UNKNOWN`, and its statement is ignored for that path; so is a fold
 * whose path names a scalar (D796).
 */
import type { Diagnostics, Range } from '@mermaid-js/core/parser-kit';
import { JSON_FOLD_ROOT, JSON_PATH_UNKNOWN } from '../codes.ts';
import { ROOT_PATH } from './path.ts';
import type { JsonClassDef, JsonStyled, JsonValue } from '../model.ts';

/** A path a statement named, and what it gives the value. */
export interface Named {
  /** The path as the model writes it. */
  readonly path: string;
  /** The path as written. */
  readonly text: string;
  readonly range: Range;
  readonly className?: string;
  readonly styles?: readonly string[];
}

/** What a fold statement does (D796, D809). */
type View = 'collapsed' | 'expanded';

/** The path of a fold statement, and its view (#1528, D809). */
export interface Fold extends Named {
  readonly view: 'collapsed' | 'expanded';
}

/** The value of each path, the first value of a path winning. */
function valuesByPath(root: JsonValue | undefined): Map<string, JsonValue> {
  const out = new Map<string, JsonValue>();
  const visit = (value: JsonValue): void => {
    if (!out.has(value.path)) out.set(value.path, value);
    if (value.type === 'object') {
      // A repeated key's later values, and all under them, are named by no path.
      const seen = new Set<string>();
      for (const m of value.members) {
        if (seen.has(m.key)) continue;
        seen.add(m.key);
        visit(m.value);
      }
    } else if (value.type === 'array') for (const item of value.items) visit(item);
  };
  if (root) visit(root);
  return out;
}

export class StyleStatements {
  private readonly defs = new Map<string, string[]>();
  private readonly named: Named[] = [];
  private readonly folds: Fold[] = [];

  /** `classDef names styles`. */
  define(names: readonly string[], styles: readonly string[]): void {
    for (const name of names) {
      const list = this.defs.get(name);
      if (list) list.push(...styles);
      else this.defs.set(name, [...styles]);
    }
  }

  /** One path of a `class` or `style` statement. */
  name(named: Named): void {
    this.named.push(named);
  }

  /** The path of a `path@{ view: collapsed }` statement (#1527). */
  fold(named: Fold): void {
    this.folds.push(named);
  }

  /** The model's `classDefs`, `styled`, `folded` and `expanded`, once the value is read. */
  resolve(
    root: JsonValue | undefined,
    diagnostics: Diagnostics | undefined
  ): { classDefs: JsonClassDef[]; styled: JsonStyled[]; folded: string[]; expanded: string[] } {
    const values = valuesByPath(root);
    const warn = (n: Named, message: string, code = JSON_PATH_UNKNOWN): void =>
      void diagnostics?.warning(code, message, n.range);
    const views = viewsOf(this.folds, values, warn);
    const asts = (view: View): string[] =>
      [...views].filter(([, v]) => v === view).map(([ast]) => ast);
    return {
      classDefs: [...this.defs].map(([name, styles]) => ({ name, styles })),
      styled: styledOf(this.named, values, warn),
      folded: asts('collapsed'),
      expanded: asts('expanded'),
    };
  }
}

/** Reports a statement's problem at its path. */
type Warn = (n: Named, message: string, code?: string) => void;

const unknownPath = (n: Named, what: string): string =>
  `No ${what} has the path \`${n.text}\`, so the statement leaves it out.`;

/** What the `class` and `style` paths give each value, in the order a value is first named. */
function styledOf(
  named: readonly Named[],
  values: ReadonlyMap<string, JsonValue>,
  warn: Warn
): JsonStyled[] {
  const styled = new Map<string, { ast: string; classes: string[]; styles: string[] }>();
  for (const n of named) {
    const ast = values.get(n.path)?.ast;
    if (ast === undefined) {
      warn(n, unknownPath(n, 'value'));
      continue;
    }
    let entry = styled.get(ast);
    if (!entry) styled.set(ast, (entry = { ast, classes: [], styles: [] }));
    if (n.className !== undefined) entry.classes.push(n.className);
    if (n.styles) entry.styles.push(...n.styles);
  }
  return [...styled.values()];
}

/**
 * The view of each folded or opened value. The last statement for a value wins (D809); a map
 * keeps the order a value is first named. Only a non-empty object or array folds (D796, D816).
 */
function viewsOf(
  folds: readonly Fold[],
  values: ReadonlyMap<string, JsonValue>,
  warn: Warn
): Map<string, View> {
  const views = new Map<string, View>();
  for (const n of folds) {
    const value = values.get(n.path);
    if (n.view === 'collapsed' && n.path === ROOT_PATH) {
      warn(
        n,
        'The root cannot be folded: it has no row to show the fold, so the statement is ignored.',
        JSON_FOLD_ROOT
      );
    } else if (value?.type !== 'object' && value?.type !== 'array') {
      warn(n, unknownPath(n, 'object or array'));
    } else if ((value.type === 'object' ? value.members : value.items).length === 0) {
      warn(
        n,
        `The value at \`${n.text}\` is empty: it has nothing to fold, so the statement is ignored.`
      );
    } else views.set(value.ast, n.view);
  }
  return views;
}
