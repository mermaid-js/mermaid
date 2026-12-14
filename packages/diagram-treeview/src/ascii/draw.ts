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
import { decodeEntities } from '@mermaid-js/core/text';
import { highlighted, type TreeViewModel, type TreeViewNode } from '../model.ts';
import { plain, written } from './names.ts';

/** Cells between the longest line and the description column. */
const DESCRIPTION_GAP = 2;

/** `line` without the spaces at its end. */
function trimSpaces(line: string): string {
  let end = line.length;
  while (end > 0 && line.charAt(end - 1) === ' ') end--;
  return line.slice(0, end);
}

/**
 * `model` as text in `charset`: `\n` line ends, no trailing blanks. Each line is built as a
 * string, not on a `Canvas`: a deep branch makes a few lines long, and a grid as wide as the
 * longest for every row would grow with depth times rows.
 */
export function drawTreeView(
  model: TreeViewModel,
  charset: 'unicode' | 'ascii',
  padding: CellPadding = 'compact'
): string {
  const seen = new Map<string, string>();
  const rows = Array.from(
    outlineRows(model.roots, (node) => node.children, charset),
    (row) => ({
      ...row,
      text: row.prefix + written(row.node, seen),
    })
  );
  const mark = charset === 'unicode' ? '▶' : '>';
  // The gutter cell of a row's line (blank on `roomy`'s line between rows), when a row is
  // highlighted.
  const gutter = rows.some((r) => highlighted(r.node))
    ? (node?: TreeViewNode): string => (highlighted(node) ? mark : ' ')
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
      return above + trimSpaces(gutter(r.node) + r.text + tail);
    })
    .join('\n');
}
