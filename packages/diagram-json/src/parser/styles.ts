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
  /** A fold statement's view (#1528, D809). */
  readonly view?: 'collapsed' | 'expanded';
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
  private readonly folds: Named[] = [];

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
  fold(named: Named): void {
    this.folds.push(named);
  }

  /** The model's `classDefs`, `styled` and `folded`, once the value is read. */
  resolve(
    root: JsonValue | undefined,
    diagnostics: Diagnostics | undefined
  ): { classDefs: JsonClassDef[]; styled: JsonStyled[]; folded: string[]; expanded: string[] } {
    const values = valuesByPath(root);
    const unknown = (n: Named, what: string): void =>
      void diagnostics?.warning(
        JSON_PATH_UNKNOWN,
        `No ${what} has the path \`${n.text}\`, so the statement leaves it out.`,
        n.range
      );
    const styled = new Map<string, { ast: string; classes: string[]; styles: string[] }>();
    for (const n of this.named) {
      const ast = values.get(n.path)?.ast;
      if (ast === undefined) {
        unknown(n, 'value');
        continue;
      }
      let entry = styled.get(ast);
      if (!entry) styled.set(ast, (entry = { ast, classes: [], styles: [] }));
      if (n.className !== undefined) entry.classes.push(n.className);
      if (n.styles) entry.styles.push(...n.styles);
    }
    // The last statement for a value wins (D809); a map keeps the order a value is first named.
    const views = new Map<string, 'collapsed' | 'expanded'>();
    for (const n of this.folds) {
      const value = values.get(n.path);
      if (n.view === 'collapsed' && n.path === ROOT_PATH)
        diagnostics?.warning(
          JSON_FOLD_ROOT,
          'The root cannot be folded: it has no row to show the fold, so the statement is ignored.',
          n.range
        );
      // Only an object or an array folds (D796).
      else if (value?.type === 'object' || value?.type === 'array')
        views.set(value.ast, n.view ?? 'collapsed');
      else unknown(n, 'object or array');
    }
    const asts = (view: string): string[] =>
      [...views].filter(([, v]) => v === view).map(([ast]) => ast);
    return {
      classDefs: [...this.defs].map(([name, styles]) => ({ name, styles })),
      styled: [...styled.values()],
      folded: asts('collapsed'),
      expanded: asts('expanded'),
    };
  }
}
