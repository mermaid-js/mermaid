/**
 * The treemap model as v12 built it (`parser.ts` `populate`, `utils.ts` `buildHierarchy`,
 * `db.ts`; parser-method §4): from the parsed rows to the {@link TreemapModel}. Classes are
 * collected first, so a row may use a class defined after it; a repeated `classDef` appends.
 * Rows nest by indent: the stack pops while its top's indent is at least the row's, only
 * sections are pushed, so a row indented under a leaf joins the leaf's parent. There are no
 * semantic errors; D402's one warning lists the values v12 read as `NaN` or not as written.
 */
import type { AstId, Diagnostics } from '@mermaid-js/core/parser-kit';
import { idEscaper } from '@mermaid-js/shared/parser/support';
import type { TreemapClass, TreemapModel, TreemapNode } from '../model.ts';
import type { TreemapClassDefNode, TreemapLeafNode, TreemapRowNode } from './ast.ts';
import { isPlainNumber } from './convert.ts';

/** D402: a value v12 read as `NaN`, or not as written (`1_000`, `1,2,3`, `1.2.3`). */
export const TREEMAP_INVALID_VALUE = 'TREEMAP_INVALID_VALUE';

/** What the parser read, for {@link normalise}. */
export interface TreemapParts {
  /** Section and leaf rows in source order, `depth` and `id` not set yet. */
  readonly rows: readonly TreemapRowNode[];
  /** Each `classDef` with its styles split as v12 split them. */
  readonly classDefs: readonly ClassDefRead[];
  /** The last in-text values ('' when none). */
  readonly title: string;
  readonly titleAstId: AstId | undefined;
  readonly accTitle: string;
  readonly accDescr: string;
  readonly frontMatterTitle: string | undefined;
}

/** A `classDef` and its styles. */
export interface ClassDefRead {
  readonly node: TreemapClassDefNode;
  readonly styles: readonly string[];
  readonly textStyles: readonly string[];
}

/** `%`, `/` and `@` percent-encoded, so a name path reads back one way. */
const escapeNameSlow = idEscaper('%/@');
const escapeName = (name: string): string =>
  name.includes('%') || name.includes('/') || name.includes('@') ? escapeNameSlow(name) : name;

/** Mutable while the tree is built; frozen in place into a {@link TreemapNode} when full. */
interface Building {
  type: TreemapNode['type'];
  name: string;
  markdown?: true;
  value?: number;
  classSelector?: string;
  depth: number;
  children: Building[];
  astId: AstId;
}

/**
 * Place the rows in the tree (v12 `buildHierarchy`), setting each row node's `depth` and `id`
 * (its name path, `@n` for a repeat). Returns the top rows.
 */
export function buildTree(rows: readonly TreemapRowNode[]): Building[] {
  const roots: Building[] = [];
  const stack: { node: Building; indent: number; path: string }[] = [];
  const paths = new Map<string, number>();
  for (const row of rows) {
    while (stack.length > 0 && (stack[stack.length - 1]?.indent ?? 0) >= row.indent) stack.pop();
    const parent = stack[stack.length - 1];
    const escaped = escapeName(row.name);
    const path = parent ? `${parent.path}/${escaped}` : escaped;
    const prev = paths.get(path);
    const n = prev === undefined ? 1 : prev + 1;
    paths.set(path, n);
    const astId = n === 1 ? `node:${path}` : `node:${path}@${n}`;
    row.id = astId;
    row.depth = stack.length;
    const node: Building = {
      type: row.type,
      name: row.name,
      depth: stack.length,
      children: [],
      astId,
    };
    if (row.markdown) node.markdown = true;
    if (row.type === 'Leaf') node.value = row.value;
    if (row.classSelector !== undefined) node.classSelector = row.classSelector;
    (parent ? parent.node.children : roots).push(node);
    if (row.type === 'Section') stack.push({ node, indent: row.indent, path });
  }
  return roots;
}

function freezeInPlace(node: Building): TreemapNode {
  for (const child of node.children) freezeInPlace(child);
  Object.freeze(node.children);
  return Object.freeze(node);
}

/** v12's class map: every `classDef` in source order, a repeat appending to the first. */
function classes(defs: readonly ClassDefRead[], freeze: boolean): TreemapClass[] {
  if (defs.length === 0) return [];
  const byName = new Map<
    string,
    { name: string; styles: string[]; textStyles: string[]; astId: AstId }
  >();
  for (const { node, styles, textStyles } of defs) {
    let c = byName.get(node.name);
    if (!c) {
      c = { name: node.name, styles: [], textStyles: [], astId: node.id };
      byName.set(node.name, c);
    }
    c.styles.push(...styles);
    c.textStyles.push(...textStyles);
  }
  const out = [...byName.values()];
  if (!freeze) return out;
  return out.map((c) => {
    Object.freeze(c.styles);
    Object.freeze(c.textStyles);
    return Object.freeze(c);
  });
}

const show = (n: number): string => (Number.isNaN(n) ? 'not a number' : String(n));

/** D402: one warning per parse, at the first such value, the others related. */
function invalidValues(rows: readonly TreemapRowNode[], diagnostics: Diagnostics): void {
  let bad: TreemapLeafNode[] | undefined;
  for (const r of rows) {
    if (r.type === 'Leaf' && !isPlainNumber(r.valueText)) (bad ??= []).push(r);
  }
  if (!bad) return;
  const [first, ...rest] = bad;
  if (!first) return;
  const listed = bad.slice(0, 5).map((r) => `\`${r.valueText}\` (read as ${show(r.value)})`);
  if (bad.length > 5) listed.push(`${bad.length - 5} more`);
  const related = rest.map((r) => ({
    message: `\`${r.valueText}\` is read as ${show(r.value)}`,
    range: r.valueRange,
  }));
  diagnostics.warning(
    TREEMAP_INVALID_VALUE,
    `Some values are not plain numbers: ${listed.join(', ')}. Write digits, with \`.\` before the decimals and \`,\` only between groups of three; a value that is not a number takes no area.`,
    first.valueRange,
    related.length > 0 ? { related } : undefined
  );
}

/** The model of a parse. */
export function normalise(
  parts: TreemapParts,
  diagnostics: Diagnostics,
  freeze = true
): Omit<TreemapModel, 'warnings'> {
  const built = buildTree(parts.rows);
  const roots: readonly TreemapNode[] = freeze ? Object.freeze(built.map(freezeInPlace)) : built;
  const cls = classes(parts.classDefs, freeze);
  invalidValues(parts.rows, diagnostics);
  const title = parts.title !== '' ? parts.title : parts.frontMatterTitle || undefined;
  return {
    roots,
    classes: freeze ? Object.freeze(cls) : cls,
    accTitle: parts.accTitle,
    accDescr: parts.accDescr,
    ...(title !== undefined ? { title } : {}),
    ...(parts.title !== '' && parts.titleAstId !== undefined
      ? { titleAstId: parts.titleAstId }
      : {}),
  };
}
