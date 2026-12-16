/**
 * `astAt` / `rangeOf` (R-LANG-6, D97): between source offsets and semantic AST ids, so a host
 * with a live preview maps the cursor to `[data-ast]` elements and a clicked element back.
 */
import type { AstId, AstNode, Range } from '@mermaid-js/core/parser-kit';

/**
 * Ids of the AST nodes around `offset` (a node contains the offsets from its start to its end,
 * both included), innermost first: deeper nodes first, then shorter ones. The document root
 * is left out.
 */
export function astAt(root: AstNode | undefined, offset: number): AstId[] {
  if (!root) return [];
  const hits: { id: AstId; depth: number; size: number }[] = [];
  const walk = (node: AstNode, depth: number) => {
    for (const c of node.children ?? []) {
      if (c.range.start > offset || offset > c.range.end) continue;
      hits.push({ id: c.id, depth, size: c.range.end - c.range.start });
      walk(c, depth + 1);
    }
  };
  walk(root, 0);
  return hits.sort((a, b) => b.depth - a.depth || a.size - b.size).map((h) => h.id);
}

/** `n:A` for `n:A@2`: the id of an element's first mention, which its drawing carries. */
const MENTION = /@\d+$/u;

/**
 * Every AST id → its source range, and the ids with a label → the label's (D944). An id
 * without a mention suffix (`n:A`) is also given the label of its last mention that has one
 * (`n:A@3`): the element is drawn with the first mention's id and the last label written.
 */
export function astRanges(root: AstNode | undefined): {
  ranges: Map<AstId, Range>;
  labels: Map<AstId, Range>;
} {
  const ranges = new Map<AstId, Range>();
  const labels = new Map<AstId, Range>();
  const drawn = new Map<AstId, Range>();
  const walk = (node: AstNode) => {
    ranges.set(node.id, node.range);
    const label = node.labelRange;
    if (label) {
      labels.set(node.id, label);
      const first = node.id.replace(MENTION, '');
      const seen = drawn.get(first);
      if (!seen || seen.start < label.start) drawn.set(first, label);
    }
    for (const c of node.children ?? []) walk(c);
  };
  if (root) walk(root);
  for (const [id, label] of drawn) labels.set(id, label);
  return { ranges, labels };
}
