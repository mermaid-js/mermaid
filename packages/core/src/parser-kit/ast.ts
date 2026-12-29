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
import {
  APOSTROPHE,
  AT,
  BACKTICK,
  CR,
  DQUOTE,
  GT,
  HASH,
  LF,
  PERCENT,
  SPACE,
  TAB,
} from './char-codes.ts';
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
   * Full syntactic span of this node's primary display label: excludes structural
   * wrappers (`[…]`, `(…)`, `{…}`, `|…|`, `: `, `as `, `title `, `label: `), includes
   * string or Markdown quote delimiters (`"…"`, `'…'`, Markdown backtick strings) when written.
   * Always lies within {@link range}. Absent when this syntax node writes no editable label.
   */
  labelRange?: Range;
  /**
   * Editable inner text span of the label (quote/Markdown delimiters excluded; for an
   * explicit empty quoted label such as `""`, an empty range `{ start, end }` between the
   * quotes). Always lies within {@link labelRange}. Omitted when identical to
   * {@link labelRange} (unquoted labels, or diagrams where quotes are literal text).
   */
  labelTextRange?: Range;
  /**
   * For a primary node whose rendered element (`data-ast`) takes its active display label
   * from another mention in the same parse (e.g. `n:B` labeled at `n:B@2`), that mention's
   * {@link AstId}.
   */
  labelSource?: AstId;
  children?: AstNode[];
}

export interface LabelRangeOptions {
  /** Which outer quote characters are syntactic delimiters to strip for `labelTextRange`. */
  readonly quotes?: 'double' | 'single' | 'both';
  /** Whether Markdown string wrappers (double quotes around backticks) are syntactic delimiters (implies double quotes). */
  readonly markdown?: boolean;
  /** Trim leading and trailing ASCII whitespace (` `, `\t`, `\r`, `\n`) from `labelRange` first. */
  readonly trim?: boolean;
}

const isAsciiSpace = (c: number): boolean => c === SPACE || c === TAB || c === CR || c === LF;

/** Whether `src[start..end)` is wrapped in outer backticks with no backtick inside. */
function isMarkdownWrapped(src: string, start: number, end: number): boolean {
  if (
    end - start < 2 ||
    src.charCodeAt(start) !== BACKTICK ||
    src.charCodeAt(end - 1) !== BACKTICK
  ) {
    return false;
  }
  for (let i = start + 1; i < end - 1; i++) {
    if (src.charCodeAt(i) === BACKTICK) return false;
  }
  return true;
}

/** Whether `src[start..end)` has matching outer syntactic quotes allowed by `options`. */
function hasMatchingQuotes(
  src: string,
  start: number,
  end: number,
  options: LabelRangeOptions
): boolean {
  if (end - start < 2) return false;
  const first = src.charCodeAt(start);
  const last = src.charCodeAt(end - 1);
  const allowDouble =
    options.markdown === true || options.quotes === 'double' || options.quotes === 'both';
  const allowSingle = options.quotes === 'single' || options.quotes === 'both';
  return (
    (allowDouble && first === DQUOTE && last === DQUOTE) ||
    (allowSingle && first === APOSTROPHE && last === APOSTROPHE)
  );
}

/**
 * Trim leading and trailing ASCII whitespace (` `, `\t`, `\r`, `\n`) from `range` in `src`.
 * Returns `undefined` when only whitespace remains.
 */
export function trimmedRange(src: string, range: Range): Range | undefined {
  let { start, end } = range;
  while (start < end && isAsciiSpace(src.charCodeAt(start))) start++;
  while (end > start && isAsciiSpace(src.charCodeAt(end - 1))) end--;
  return end > start ? { start, end } : undefined;
}

/**
 * Compute `labelRange` (syntactic) and optional `labelTextRange` (inner editable text,
 * omitted when identical to `labelRange`) for a label at `range` in `src`. For an explicit
 * empty quoted string (`""`, `''`, or empty Markdown string), `labelTextRange` is an empty range inside
 * the delimiters.
 */
export function labelRanges(
  src: string,
  range: Range,
  options: LabelRangeOptions = {}
): { labelRange: Range; labelTextRange?: Range } {
  let { start, end } = range;
  if (options.trim) {
    while (start < end && isAsciiSpace(src.charCodeAt(start))) start++;
    while (end > start && isAsciiSpace(src.charCodeAt(end - 1))) end--;
  }
  const labelRange: Range = { start, end };
  if (!hasMatchingQuotes(src, start, end, options)) return { labelRange };
  let innerStart = start + 1;
  let innerEnd = end - 1;
  if (
    options.markdown === true &&
    src.charCodeAt(start) === DQUOTE &&
    isMarkdownWrapped(src, innerStart, innerEnd)
  ) {
    innerStart++;
    innerEnd--;
  }
  return { labelRange, labelTextRange: { start: innerStart, end: innerEnd } };
}

/**
 * Assign `labelRange` and optional `labelTextRange` on `node`, omitting `labelTextRange`
 * whenever it equals `labelRange`. Accepts either the result of {@link labelRanges} or an
 * explicit `range` and optional `textRange`.
 */
export function setLabel(
  node: AstNode,
  label: Range | { readonly labelRange: Range; readonly labelTextRange?: Range },
  textRange?: Range
): void {
  const range = 'labelRange' in label ? label.labelRange : label;
  const text = 'labelRange' in label ? label.labelTextRange : textRange;
  node.labelRange = range;
  if (text && (text.start !== range.start || text.end !== range.end)) {
    node.labelTextRange = text;
  } else {
    delete node.labelTextRange;
  }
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
