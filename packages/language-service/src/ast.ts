/**
 * `astAt` / `rangeOf` / `labelOf` (R-LANG-6, D97): between source offsets and semantic AST ids,
 * so a host with a live preview maps the cursor to `[data-ast]` elements, clicks back to source,
 * and double-clicks to the editable label span.
 */
import type { AstId, AstNode, Range } from '@mermaid-js/core/parser-kit';

/** Editable label spans of an AST element (D966). */
export interface AstLabel {
  /** Full syntactic span of the label (quotes/Markdown backticks included). */
  readonly range: Range;
  /** Editable inner text span (delimiters excluded; equals {@link range} when unquoted). */
  readonly textRange: Range;
  /** The AST node carrying the active label (may differ from the queried id for merged mentions). */
  readonly nodeId: AstId;
}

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

/** Every AST id → its source range. */
export function astRanges(root: AstNode | undefined): Map<AstId, Range> {
  const out = new Map<AstId, Range>();
  const walk = (node: AstNode) => {
    out.set(node.id, node.range);
    for (const c of node.children ?? []) walk(c);
  };
  if (root) walk(root);
  return out;
}

/** Every AST id in document order, excluding the root. */
export function astNodeIds(root: AstNode | undefined): AstId[] {
  if (!root) return [];
  const out: AstId[] = [];
  const walk = (node: AstNode) => {
    for (const c of node.children ?? []) {
      out.push(c.id);
      walk(c);
    }
  };
  walk(root);
  return out;
}

const isRange = (r: unknown): r is Range => {
  if (typeof r !== 'object' || r === null) return false;
  const { start, end } = r as Partial<Range>;
  return typeof start === 'number' && typeof end === 'number' && start >= 0 && start <= end;
};

const holds = (outer: Range, inner: Range): boolean =>
  outer.start <= inner.start && inner.end <= outer.end;

/** Follow `labelSource` pointers from `startId`, memoizing every visited node in `resolved`. */
function resolveLabelTarget(
  startId: AstId,
  nodes: ReadonlyMap<AstId, AstNode>,
  resolved: Map<AstId, AstNode>
): AstNode {
  const cached = resolved.get(startId);
  if (cached) return cached;
  const startNode = nodes.get(startId)!;
  if (typeof startNode.labelSource !== 'string') {
    resolved.set(startId, startNode);
    return startNode;
  }
  const chain: AstId[] = [startId];
  const seen = new Set<AstId>(chain);
  let cur: AstNode = startNode;
  while (typeof cur.labelSource === 'string') {
    const nextId = cur.labelSource;
    const hit = resolved.get(nextId);
    if (hit) {
      cur = hit;
      break;
    }
    if (seen.has(nextId)) break;
    const next = nodes.get(nextId);
    if (!next) break;
    seen.add(nextId);
    chain.push(nextId);
    cur = next;
  }
  const target = isRange(cur.labelRange) ? cur : startNode;
  for (const id of chain) resolved.set(id, isRange(cur.labelRange) ? cur : nodes.get(id)!);
  return target;
}

/**
 * Every AST id with an editable label → its resolved {@link AstLabel}. Follows `labelSource`
 * pointers (with cycle protection) and ignores malformed ranges from third-party facets.
 */
export function astLabels(root: AstNode | undefined, textLength: number): Map<AstId, AstLabel> {
  const out = new Map<AstId, AstLabel>();
  if (!root) return out;
  const nodes = new Map<AstId, AstNode>();
  const walk = (node: AstNode) => {
    nodes.set(node.id, node);
    for (const c of node.children ?? []) walk(c);
  };
  walk(root);
  const bounds: Range = { start: 0, end: textLength };
  const resolved = new Map<AstId, AstNode>();
  for (const id of nodes.keys()) {
    const target = resolveLabelTarget(id, nodes, resolved);
    const lr = target.labelRange;
    if (!isRange(lr) || !holds(bounds, lr)) continue;
    const tr =
      isRange(target.labelTextRange) && holds(lr, target.labelTextRange)
        ? target.labelTextRange
        : lr;
    out.set(
      id,
      Object.freeze({
        range: Object.freeze({ start: lr.start, end: lr.end }),
        textRange: Object.freeze({ start: tr.start, end: tr.end }),
        nodeId: target.id,
      })
    );
  }
  return out;
}
