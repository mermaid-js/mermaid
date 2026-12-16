/**
 * AST base types and semantic AST ids (DESIGN §4.2, R-PARSE-8, D53, D69).
 *
 * An `AstId` is built from the user's own names, never from offsets, so it survives edits
 * elsewhere in the text, including edits to the element's own label:
 *
 * | element                       | id          |
 * | ----------------------------- | ----------- |
 * | node `A`                      | `n:A`       |
 * | the 2nd mention of node `A`   | `n:A@2`     |
 * | edge `A --> B`                | `e:A>B`     |
 * | the 2nd parallel `A`→`B` edge | `e:A>B#2`   |
 * | subgraph `one`                | `s:one`     |
 * | 3rd unnamed `st` statement    | `st:3`      |
 *
 * `%`, `>`, `@` and `#` inside names are percent-encoded (`%25`, `%3E`, `%40`, `%23`).
 * Renderers write the id as `data-ast`.
 */
import { AT, BACKTICK, CR, DQUOTE, GT, HASH, LF, PERCENT, SPACE, TAB } from './char-codes.ts';
import type { Range } from './positions.ts';

/** Semantic AST id, e.g. `n:A`, `e:A>B#2`, `st:3`. */
export type AstId = string;

/**
 * The id a lean parse without ids (`LeanParseOptions.astIds` unset) puts in the model where it
 * would carry an id that only `data-ast` reads. A draw without `data-ast` never writes it.
 */
export const NO_AST_ID: AstId = '';

/**
 * Base of every AST node. Diagrams export one interface per node kind that extends this
 * with a literal `type` and their own fields (e.g. `FlowNodeStmt`, `FlowEdge`).
 */
export interface AstNode<T extends string = string> {
  id: AstId;
  type: T;
  /** Source span in the original text. */
  range: Range;
  /**
   * The span of the text the element draws as its label, as the user would retype it: no
   * brackets, pipes, `:` separator, quotes, Markdown backticks or surrounding blanks (D944).
   * Left out when the element has no label of its own, such as a node drawn with its id: that
   * text is a name other statements refer to, and retyping it would rename the element.
   */
  labelRange?: Range;
  children?: AstNode[];
}

const blank = (c: number) => c === SPACE || c === TAB || c === LF || c === CR;

/**
 * `range` of `src` without its surrounding blanks, then one pair of double quotes around it,
 * then the blanks and one pair of backticks inside those (a quoted Markdown label): the
 * {@link AstNode.labelRange} of a label whose tokens span `range`.
 */
export function labelRangeIn(src: string, range: Range): Range {
  let { start, end } = range;
  const trim = () => {
    while (start < end && blank(src.charCodeAt(start))) start++;
    while (end > start && blank(src.charCodeAt(end - 1))) end--;
  };
  const unwrap = (c: number) => {
    if (end - start < 2 || src.charCodeAt(start) !== c || src.charCodeAt(end - 1) !== c) return;
    start++;
    end--;
    trim();
  };
  trim();
  unwrap(DQUOTE);
  unwrap(BACKTICK);
  return { start, end };
}

/**
 * Set `node.labelRange` to the {@link labelRangeIn} of `range`, unless it is empty: a blank
 * label after a keyword (`section` and nothing) has no text of its own to retype.
 */
export function setLabelRange(node: { labelRange?: Range }, src: string, range: Range): void {
  const label = labelRangeIn(src, range);
  if (label.end > label.start) node.labelRange = label;
}

/**
 * A `click … callback` / `call` statement as an AST node carries it (R-SVG-5, DESIGN §12.3):
 * the AST node of the statement has a `callback` field of this shape. Diagram-agnostic, so
 * an extension (the interactions plugin) can find callbacks in any diagram's AST.
 */
export interface AstCallback {
  /** Ids of the elements the callback is bound to (the rendered `data-id`), as written. */
  targets: string[];
  /** The function name as written (`fn`, `app.handlers.fn`). */
  name: string;
  /** The text between the parentheses of `call fn(…)`, as written. */
  args?: string;
}

/**
 * The arguments of an {@link AstCallback} as v12's `setClickFunc` passed them: `args` split at
 * each comma followed by an even number of `"` up to the end
 * (`/,(?=(?:(?:[^"]*"){2})*[^"]*$)/`, here a linear scan), each item trimmed and stripped of
 * one pair of surrounding quotes (a lone `"` both starts and ends with one, so it becomes `''`,
 * as v12's `substr(1, length - 2)` gave); `[id]`, the element's id, when there are no
 * arguments (D675).
 */
export function callbackArgs(id: string, args: string | undefined): string[] {
  if (args === undefined) return [id];
  let after = 0;
  for (const c of args) if (c === '"') after++;
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i <= args.length; i++) {
    const c = args[i];
    if (c === '"') after--;
    else if (i === args.length || (c === ',' && after % 2 === 0)) {
      const item = args.slice(from, i).trim();
      out.push(item.startsWith('"') && item.endsWith('"') ? item.slice(1, -1) : item);
      from = i + 1;
    }
  }
  return out;
}

/**
 * An element menu as an AST node carries it (R-PLUG-9, D105): the AST node of a menu statement
 * (sequence `link`, `links`, `properties`, `details`) has a `menu` field of this shape. The
 * `menu` field name is reserved for this on every AST node, as `callback` is for `AstCallback`;
 * a value of another shape is skipped.
 * Diagram-agnostic, so the interactions plugin can find menus in any diagram's AST. Statements
 * for the same `target` add up in source order, later labels and keys replacing earlier ones.
 * The svg never draws a menu. The interactions plugin claims `menus`; without it a diagram
 * drops them (spec #125: silently).
 */
export interface AstMenu {
  /** Id of the element the menu belongs to (the rendered `data-id`), as written. */
  target: string;
  /**
   * Menu entries, label to URL, in v12's order (object key order). URLs are checked as link URLs
   * (`checkUrl`); a refused one becomes `about:blank`, as v12's `sanitizeUrl` made it.
   */
  links?: Readonly<Record<string, unknown>>;
  /** Element properties; the plugin reads `class` (extra classes for the menu panel). */
  properties?: Readonly<Record<string, unknown>>;
  /**
   * Id of a page element whose text is JSON `{ "links": {…}, "properties": {…} }`, read when
   * the svg is mounted (v12 `details`).
   */
  details?: string;
}

function esc(name: string): string {
  for (let i = 0; i < name.length; i++) {
    const c = name.charCodeAt(i);
    if (c === PERCENT || c === GT || c === AT || c === HASH) {
      return name.replace(/[%>@#]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
    }
  }
  return name;
}

function bump<K>(seen: Map<K, number>, key: K): number {
  const n = (seen.get(key) ?? 0) + 1;
  seen.set(key, n);
  return n;
}

/** `n:<name>`: the id of a node's first mention, which is also its vertex's id. */
export function nodeId(name: string): AstId {
  return `n:${esc(name)}`;
}

/**
 * Hands out the ids of one parse. Create one per parse; ids depend on call order. Mentions are
 * counted by the names as written, per kind: escaping is one-to-one, so this counts the same
 * as counting the ids without building them first.
 */
export class AstIds {
  private readonly nodes = new Map<string, number>();
  private readonly edges = new Map<string, Map<string, number>>();
  private readonly subgraphs = new Map<string, number>();
  private readonly statements = new Map<string, number>();

  /** `n:<name>`, then `n:<name>@2`, `@3`, … for later mentions. */
  node(name: string): AstId {
    const n = bump(this.nodes, name);
    const id = nodeId(name);
    return n === 1 ? id : `${id}@${n}`;
  }

  /** `e:<from>><to>`, then `#2`, `#3`, … for parallel edges. */
  edge(from: string, to: string): AstId {
    let ends = this.edges.get(from);
    if (!ends) this.edges.set(from, (ends = new Map<string, number>()));
    const n = bump(ends, to);
    const id = `e:${esc(from)}>${esc(to)}`;
    return n === 1 ? id : `${id}#${n}`;
  }

  /** `s:<id>`, then `@2`, … if the same subgraph id is opened again. */
  subgraph(name: string): AstId {
    const n = bump(this.subgraphs, name);
    const id = `s:${esc(name)}`;
    return n === 1 ? id : `${id}@${n}`;
  }

  /** `<kind>:<n>`: 1-based ordinal among the statements of `kind` with no user name. */
  statement(kind: string): AstId {
    return `${kind}:${bump(this.statements, kind)}`;
  }
}
