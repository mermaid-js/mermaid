// cspell:words preorder
// Draws a treeView on the text grid (D488): `tree(1)` style from the first real row, with no
// `/` row. A node at the top is a line of its own at column 0; a node under it hangs from its
// parent's column by `├── ` (`└── ` for the last child), each ancestor below the top adding
// `│   ` while it has siblings still to come, else four blanks. Directories keep their `/`. The
// descriptions sit in one column, two cells past the longest line; a highlighted row is marked
// in a one-cell gutter, there only when a row is highlighted. `ascii.padding: roomy` (D77) puts
// a line between rows that carries on the connectors (`│`), which the box pass drops as
// decoration, so the drawing reads back the same.
import { outlineRows } from '@mermaid-js/shared/ascii/outline';
import { cellWidth } from '@mermaid-js/core/ascii';
import type { CellPadding } from '@mermaid-js/core/layout';
import { decodeEntities, Style } from '@mermaid-js/core/text';
import { highlighted, type TreeViewModel, type TreeViewNode } from '../model.ts';
import type { TreeViewLayout, TreeViewText } from '../layout/types.ts';
import { markRuns, type Run, ownerFor, type StyleCells } from '@mermaid-js/shared/ascii/styles';
import { plain, written } from './names.ts';

/** Cells between the longest line and the description column. */
const DESCRIPTION_GAP = 2;

/** `line` without the spaces at its end. */
function trimSpaces(line: string): string {
  let end = line.length;
  while (end > 0 && line.charAt(end - 1) === ' ') end--;
  return line.slice(0, end);
}

// Retain the source spellings in the drawing while locating runs in the text between tags.
function nameStyles(content: string, label: TreeViewText): Uint8Array {
  const styles = new Uint8Array(content.length);
  let cursor = 0;
  for (const line of label.runs!.lines) {
    for (const run of line) {
      const offset = content.indexOf(run.text, cursor);
      if (offset < 0) continue;
      cursor = offset + run.text.length;
      styles.fill(run.style, offset, cursor);
    }
  }
  return styles;
}

function splitStyles(span: string, styles: Uint8Array, offset: number): Run[] {
  const runs: Run[] = [];
  let start = 0;
  while (start < span.length) {
    const style = styles[offset + start]!;
    let end = start + 1;
    while (end < span.length && styles[offset + end] === style) end++;
    runs.push({ text: span.slice(start, end), style });
    start = end;
  }
  return runs;
}

/** Adjacent tags may give one measured run several source spans. Keep tags in their base style. */
function markName(
  mark: StyleCells,
  name: string,
  label: TreeViewText | undefined,
  at: { x: number; y: number },
  directory: boolean
): void {
  const base = directory ? Style.Bold : 0;
  mark(at.x, at.y, cellWidth(name), ownerFor('label', undefined, base));
  if (!label?.runs) return;
  // The label handler may retain a tag as text, e.g. an image when imageLabels is off.
  // Such a span remains searchable just like the other characters in that run.
  const tag = /(<\/?(?:a|b|br|del|em|i|img|ins|s|strike|strong|sub|sup|u)(?:\s[^<>]*)?\/?>)/giu;
  const literal = new Set(label.text.match(tag));
  const spans = name.split(tag);
  const consumed = (span: string, index: number) => index % 2 !== 0 && !literal.has(span);
  const styles = nameStyles(spans.filter((span, i) => !consumed(span, i)).join(''), label);
  let offset = 0;
  const runs = spans.flatMap((span, i) => {
    if (consumed(span, i)) return [{ text: span, style: 0 }];
    const part = splitStyles(span, styles, offset);
    offset += span.length;
    return part;
  });
  markRuns(mark, at.x, at.y, runs, Infinity, { base });
}

/**
 * `model` as text in `charset`: `\n` line ends, no trailing blanks. Each line is built as a
 * string, not on a `Canvas`: a deep branch makes a few lines long, and a grid as wide as the
 * longest for every row would grow with depth times rows.
 */
export function drawTreeView(
  model: TreeViewModel,
  charset: 'unicode' | 'ascii',
  padding: CellPadding = 'compact',
  mark?: StyleCells,
  layout?: TreeViewLayout
): string {
  const seen = new Map<string, string>();
  const rows = Array.from(
    outlineRows(model.roots, (node) => node.children, charset),
    (row) => ({
      ...row,
      text: row.prefix + written(row.node, seen),
    })
  );
  const marker = charset === 'unicode' ? '▶' : '>';
  // The gutter cell of a row's line (blank on `roomy`'s line between rows), when a row is
  // highlighted.
  const gutter = rows.some((r) => highlighted(r.node))
    ? (node?: TreeViewNode): string => (highlighted(node) ? marker : ' ')
    : (): string => '';
  const widths = rows.map((r) => cellWidth(r.text));
  let column = 0;
  for (const w of widths) column = Math.max(column, w);
  column += DESCRIPTION_GAP;
  const roomy = padding === 'roomy';
  return rows
    .map((r, i) => {
      const above = roomy && i > 0 ? `${trimSpaces(gutter() + r.above)}\n` : '';
      const { description } = r.node;
      const tail =
        description === undefined
          ? ''
          : ' '.repeat(column - widths[i]!) + plain(decodeEntities(description));
      if (mark) {
        const y = roomy ? i * 2 : i;
        const left = gutter(r.node).length;
        if (left && highlighted(r.node)) mark(0, y, left, { role: 'series', series: 0 });
        mark(left, y, r.prefix.length, { role: 'connector' });
        if (above) mark(left, y - 1, r.above.length, { role: 'connector' });
        markName(
          mark,
          r.text.slice(r.prefix.length),
          layout?.rows[i + 1]?.label,
          { x: left + r.prefix.length, y },
          r.node.directory
        );
        if (tail)
          mark(
            left + column,
            y,
            cellWidth(plain(decodeEntities(description!))),
            ownerFor('label', undefined, Style.Italic)
          );
      }
      return above + trimSpaces(gutter(r.node) + r.text + tail);
    })
    .join('\n');
}
