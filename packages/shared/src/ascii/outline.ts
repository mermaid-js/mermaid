/** A node's connectors in a text outline, including those continued on extra label lines. */
export interface OutlineRow<T> {
  node: T;
  prefix: string;
  continuation: string;
  above: string;
}

/** Walk each root in display order. An explicit stack also handles deep branches. */
export function* outlineRows<T>(
  roots: readonly T[],
  childrenOf: (node: T) => readonly T[],
  charset: 'ascii' | 'unicode',
  narrow = false
): Generator<OutlineRow<T>> {
  const unicode = charset === 'unicode';
  const stem = unicode ? '│' : '|';
  const dash = (unicode ? '─' : '-').repeat(narrow ? 0 : 2);
  const tee = (unicode ? '├' : '|') + dash + ' ';
  const end = (unicode ? '└' : '`') + dash + ' ';
  const blank = ' '.repeat(tee.length);
  const bar = stem + blank.slice(1);
  const stack = roots.map((node) => ({ node, prefix: '', continuation: '', above: '' })).reverse();
  while (stack.length) {
    const row = stack.pop()!;
    yield row;
    const children = childrenOf(row.node);
    for (let i = children.length - 1; i >= 0; i--) {
      const last = i === children.length - 1;
      stack.push({
        node: children[i]!,
        prefix: row.continuation + (last ? end : tee),
        continuation: row.continuation + (last ? blank : bar),
        above: row.continuation + stem,
      });
    }
  }
}
