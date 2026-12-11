/**
 * The parity bridge for #1368's shape-data label rule (#1432, #1548), shared by the flowchart
 * and agentflow adapters.
 *
 * v12 read `A@{ label: "…" }` with no `labelType` as markdown; v13 reads it as text, unless the
 * value is a markdown string (a value in backticks, with no backtick inside), which it reads as
 * markdown without the backticks. That one difference is bridged here, on v12's side, instead
 * of switching off the whole model comparison for every source with such a label: the bridge
 * reads v12's label of those vertices, and only of those, by the #1368 rule.
 *
 * Which vertices those are is taken from the source, not from the v13 model: the v13 AST gives
 * each node mention, its bracket label and its `@{ … }` block, and the block is read with
 * js-yaml as v12 read it. A vertex is bridged only when its last label came from a block with a
 * string `label` and no `labelType`, and v12's label of it is that string (with `markdown`, in
 * flowchart). Anything else is compared as it is.
 */
import { JSON_SCHEMA, load } from 'js-yaml';
import type { AstNode, Range } from '@mermaid-js/core/parser-kit';

/** A node mention of the flow family's AST, as far as the bridge reads it. */
interface NodeMention extends AstNode<'Node'> {
  name: string;
  label?: unknown;
  dataRange?: Range;
}

const DIRECTIVES = /%%\{[\s\S]*?\}%%/g;

/**
 * The text v12's lexer made of the `@{ … }` blocks in `text`: what is between the braces, blocks
 * back to back joined, and in a double-quoted string each line break with the blanks after it
 * made `<br/>` (`flow.jison`'s `shapeData` and `shapeDataStr` states). Undefined when a block or
 * a string is not closed.
 */
function v12BlockText(text: string): string | undefined {
  let i = text.indexOf('@{');
  if (i < 0) return undefined;
  let out = '';
  while (text.startsWith('@{', i)) {
    const body = blockBody(text, i + 2);
    if (body === undefined) return undefined;
    out += body.text;
    i = body.end + 1;
  }
  return out.replaceAll(/"[^"]*"/g, (s) => s.replaceAll(/\n\s*/g, '<br/>'));
}

/** What is between `start` and the `}` that closes the block, outside strings; or undefined. */
function blockBody(text: string, start: number): { text: string; end: number } | undefined {
  const piece = /"[^"]*"|[^"}]+/y;
  piece.lastIndex = start;
  let end = start;
  while (piece.exec(text)) end = piece.lastIndex;
  return text[end] === '}' ? { text: text.slice(start, end), end } : undefined;
}

/** The `@{ … }` block at `range` of `source` as v12 read it, or undefined when it cannot. */
function readBlock(source: string, range: Range): Record<string, unknown> | undefined {
  // v12 removed directives before it lexed, wherever in a line they were.
  const text = source.slice(range.start, range.end).replaceAll(DIRECTIVES, '');
  const inner = v12BlockText(text);
  if (inner === undefined) return undefined;
  // v12's `addVertex`: a block on one line is wrapped in braces, one over several lines is not.
  const yaml = inner.includes('\n') ? inner + '\n' : '{\n' + inner + '\n}';
  try {
    const doc = load(yaml, { schema: JSON_SCHEMA });
    return typeof doc === 'object' && doc !== null && !Array.isArray(doc)
      ? (doc as Record<string, unknown>)
      : undefined;
  } catch {
    return undefined;
  }
}

function* mentions(node: AstNode): Generator<NodeMention> {
  if (node.type === 'Node') yield node as NodeMention;
  for (const child of node.children ?? []) yield* mentions(child);
}

/**
 * The vertex ids whose last label, in source order, was a shape-data `label` that is a string
 * and has no `labelType` beside it, each with that label as written. A later bracket label, a
 * later block with a `labelType` or a non-string label, or a block js-yaml cannot read, takes
 * the vertex out again.
 */
export function untypedDataLabels(source: string, ast: AstNode): Map<string, string> {
  const out = new Map<string, string>();
  for (const node of mentions(ast)) {
    if (node.label !== undefined) out.delete(node.name);
    if (node.dataRange === undefined) continue;
    const doc = readBlock(source, node.dataRange);
    if (doc === undefined) out.delete(node.name);
    else if (typeof doc.label === 'string' && doc.label !== '' && doc.labelType === undefined)
      out.set(node.name, doc.label);
    else if (doc.label) out.delete(node.name);
  }
  return out;
}

/** A shape-data label with no `labelType`, read by #1368's rule. */
export function readUntypedDataLabel(label: string): {
  text: string;
  labelType: 'text' | 'markdown';
} {
  const md = /^`([^`]*)`$/.exec(label.trim());
  return md ? { text: md[1] as string, labelType: 'markdown' } : { text: label, labelType: 'text' };
}
