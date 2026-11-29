/**
 * What `classDef`, `class` and `style` collect (#1525, D793). The statements may stand before
 * the JSON value as well as after it, so a path is resolved only once the value is read: each
 * path names the value whose path it is, the first of a repeated key. A path that names nothing
 * is the warning `JSON_PATH_UNKNOWN`, and its statement is ignored for that path.
 */
import type { Diagnostics, Range } from '@mermaid-js/core/parser-kit';
import { JSON_PATH_UNKNOWN } from '../codes.ts';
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

/** The AST id of each path's value, the first value of a path winning. */
function astsByPath(root: JsonValue | undefined): Map<string, string> {
  const out = new Map<string, string>();
  const visit = (value: JsonValue): void => {
    if (!out.has(value.path)) out.set(value.path, value.ast);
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

  /** The model's `classDefs` and `styled`, once the value is read. */
  resolve(
    root: JsonValue | undefined,
    diagnostics: Diagnostics | undefined
  ): { classDefs: JsonClassDef[]; styled: JsonStyled[] } {
    const asts = astsByPath(root);
    const styled = new Map<string, { ast: string; classes: string[]; styles: string[] }>();
    for (const n of this.named) {
      const ast = asts.get(n.path);
      if (ast === undefined) {
        diagnostics?.warning(
          JSON_PATH_UNKNOWN,
          `No value has the path \`${n.text}\`, so the statement leaves it out.`,
          n.range
        );
        continue;
      }
      let entry = styled.get(ast);
      if (!entry) styled.set(ast, (entry = { ast, classes: [], styles: [] }));
      if (n.className !== undefined) entry.classes.push(n.className);
      if (n.styles) entry.styles.push(...n.styles);
    }
    return {
      classDefs: [...this.defs].map(([name, styles]) => ({ name, styles })),
      styled: [...styled.values()],
    };
  }
}
