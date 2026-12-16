/**
 * Pure helpers for the AST section of the v13 demo (`V13Ast.vue`): the tree as rows, and the
 * lookups between source offsets and AST ids that `@mermaid-js/language-service` does with
 * `astAt` and `rangeOf`, done here on the tree the pane sends.
 */
/** One node of a diagram's AST, as the pane sends it: plain data, ranges into the source. */
export interface AstTree {
  id: string;
  type: string;
  range: { start: number; end: number };
  children: AstTree[];
}

export interface AstRow {
  id: string;
  type: string;
  depth: number;
  branch: boolean;
  start: number;
  end: number;
  /** The node's source text on one line, shortened. */
  text: string;
}

/** `text` on one line, at most `max` characters. */
export function snippet(text: string, max = 36): string {
  const line = text.replace(/\s*\n\s*/g, ' ⏎ ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

/** Every node below the root, in source order, with its depth (the root's children are 0). */
export function astRows(tree: AstTree | undefined, source: string): AstRow[] {
  const rows: AstRow[] = [];
  const walk = (node: AstTree, depth: number) => {
    for (const child of node.children) {
      const { start, end } = child.range;
      rows.push({
        id: child.id,
        type: child.type,
        depth,
        branch: child.children.length > 0,
        start,
        end,
        text: snippet(source.slice(start, end)),
      });
      walk(child, depth + 1);
    }
  };
  if (tree) walk(tree, 0);
  return rows;
}

// Descendants of a folded row are contiguous and deeper than the row itself.
export function visibleRows(rows: AstRow[], folded: ReadonlySet<string>): AstRow[] {
  let hiddenBelow = Infinity;
  return rows.filter((row) => {
    if (row.depth > hiddenBelow) return false;
    hiddenBelow = folded.has(row.id) ? row.depth : Infinity;
    return true;
  });
}

/** Prefer the innermost drawn node. Keep the mention id for its exact source range. */
export function astIdAtCursor(
  tree: AstTree,
  offset: number,
  drawn: ReadonlySet<string>
): string | null {
  const ids = astIdsAt(tree, offset);
  return ids.find((id) => drawnIds([id]).some((key) => drawn.has(key))) ?? ids[0] ?? null;
}

/**
 * The ids of the nodes around `offset`, innermost first: deeper nodes first, then shorter
 * ones. A node holds the offsets from its start to its end, both included. The root is left out.
 */
export function astIdsAt(tree: AstTree | undefined, offset: number): string[] {
  const hits: { id: string; depth: number; size: number }[] = [];
  const walk = (node: AstTree, depth: number) => {
    for (const child of node.children) {
      if (child.range.start > offset || offset > child.range.end) continue;
      hits.push({ id: child.id, depth, size: child.range.end - child.range.start });
      walk(child, depth + 1);
    }
  };
  if (tree) walk(tree, 0);
  return hits.sort((a, b) => b.depth - a.depth || a.size - b.size).map((hit) => hit.id);
}

/** The source range of the node `id`. */
export function astRangeOf(
  tree: AstTree | undefined,
  id: string
): { from: number; to: number } | null {
  const stack = tree ? [tree] : [];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (node.id === id) return { from: node.range.start, to: node.range.end };
    stack.push(...node.children);
  }
  return null;
}

/**
 * The ids to look for in the SVG, in order: each id as it is, then without its `@n` suffix. Most
 * repeated mentions (`n:A@2`) are drawn as their first (`n:A`), but some keep the suffix (a
 * radar's second `title@2`). A literal `@` in a name is written `%40`, so the suffix is always a
 * mention count.
 */
export function drawnIds(ids: readonly string[]): string[] {
  return [...new Set(ids.flatMap((id) => [id, id.replace(/@\d+$/, '')]))];
}

/**
 * The nodes that hold `id`, outermost first and without the root, and every node below it, in
 * source order.
 */
export function astFamily(
  tree: AstTree | undefined,
  id: string
): { ancestors: string[]; descendants: string[] } {
  const below = (node: AstTree): string[] =>
    node.children.flatMap((child) => [child.id, ...below(child)]);
  const find = (node: AstTree, path: string[]): ReturnType<typeof astFamily> | null => {
    for (const child of node.children) {
      if (child.id === id) return { ancestors: path, descendants: below(child) };
      const found = find(child, [...path, child.id]);
      if (found) return found;
    }
    return null;
  };
  return (tree && find(tree, [])) ?? { ancestors: [], descendants: [] };
}
