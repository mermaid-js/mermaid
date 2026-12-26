// cspell:words preorder
// Draws a treeView on the text grid (D488): `tree(1)` style from the first real row, with no
// `/` row. A node at the top is a line of its own at column 0; a node under it hangs from its
// parent's column by `├── ` (`└── ` for the last child), each ancestor below the top adding
// `│   ` while it has siblings still to come, else four blanks. Directories keep their `/`. The
// descriptions sit in one column, two cells past the longest line; a highlighted row is marked
// in a one-cell gutter, there only when a row is highlighted. `ascii.padding: roomy` (D77) puts
// a line between rows that carries on the connectors (`│`), which the box pass drops as
// decoration, so the drawing reads back the same.
import type { TextRenderContext } from '@mermaid-js/core';
import { outlineRows } from '@mermaid-js/shared/ascii/outline';
import { cellWidth } from '@mermaid-js/core/ascii';
import type { CellPadding } from '@mermaid-js/core/layout';
import { decodeEntities, labelSource, Style } from '@mermaid-js/core/text';
import { labelTagRanges } from '@mermaid-js/core/text/label-tags';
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

interface NameSpan {
  text: string;
  markup: boolean;
}

function nameTokens(
  raw: string,
  markdown: boolean,
  inline: TextRenderContext['inline']
): NameSpan[] {
  const spans: NameSpan[] = [];
  let cursor = 0;
  for (const { start, end } of labelTagRanges(raw, markdown, inline)) {
    if (start > cursor) spans.push({ text: raw.slice(cursor, start), markup: false });
    spans.push({ text: raw.slice(start, end), markup: true });
    cursor = end;
  }
  if (cursor < raw.length) spans.push({ text: raw.slice(cursor), markup: false });
  return spans;
}

/** Classify tags before decoding entities: an authored &lt;b&gt; is content even when
 * a different occurrence of <b> in the same name changes the style. */
function sourceSpans(
  raw: string,
  label: TreeViewText,
  markdown: boolean,
  inline: TextRenderContext['inline']
): NameSpan[] {
  let cursor = 0;
  return nameTokens(raw, markdown, inline).map((span) => {
    const text = plain(decodeEntities(span.text));
    if (span.markup) {
      // The label handler can retain an optional link or image as literal text.
      const optional = /^<\/?(?:a|img)\b/iu.test(span.text);
      if (!optional || !label.text.startsWith(text, cursor)) return { text, markup: true };
    }
    // Markdown delimiters and the writer's quotes can be present in the source spelling only.
    for (const ch of text) if (label.text.startsWith(ch, cursor)) cursor += ch.length;
    return { text, markup: false };
  });
}

/** Adjacent tags may give one measured run several source spans. Preserve the chosen name
 * form's outer quotes and directory slash in the base style. */
function markName(
  mark: StyleCells,
  writtenName: string,
  label: TreeViewText | undefined,
  at: {
    x: number;
    y: number;
    node: TreeViewNode;
    ctx: Pick<TextRenderContext, 'config' | 'inline'>;
  }
): void {
  const { node, ctx } = at;
  const base = node.directory ? Style.Bold : 0;
  mark(at.x, at.y, cellWidth(writtenName), ownerFor('label', undefined, base));
  if (!label?.runs) return;
  const raw = node.markdown ? node.name.slice(1, -1) : node.name;
  const mode = labelSource(raw, { markdown: node.markdown === true }, ctx.config).markup;
  const spans = sourceSpans(raw, label, mode === 'markdown', ctx.inline);
  const name = spans.map((span) => span.text).join('');
  const left = writtenName.indexOf(name);
  if (left < 0) return;
  const styles = nameStyles(
    spans
      .filter((span) => !span.markup)
      .map((span) => span.text)
      .join(''),
    label
  );
  let offset = 0;
  const runs = spans.flatMap(({ text, markup }) => {
    if (markup) return [{ text, style: 0 }];
    const part = splitStyles(text, styles, offset);
    offset += text.length;
    return part;
  });
  markRuns(mark, at.x + cellWidth(writtenName.slice(0, left)), at.y, runs, Infinity, { base });
}

// A zero-cell span is reserved for an explicit break in a label.
function markConnectors(
  mark: StyleCells,
  x: number,
  y: number,
  prefix: string,
  above: string
): void {
  if (prefix) mark(x, y, prefix.length, { role: 'connector' });
  if (above) mark(x, y - 1, above.length, { role: 'connector' });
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
  ctx?: Pick<TextRenderContext, 'config' | 'styleCells' | 'inline'>,
  layout?: TreeViewLayout
): string {
  const mark = ctx?.styleCells;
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
  const rowSpacing = roomy ? 2 : 1;
  return rows
    .map((r, i) => {
      const above = roomy && i > 0 ? `${trimSpaces(gutter() + r.above)}\n` : '';
      const { description } = r.node;
      const tail =
        description === undefined
          ? ''
          : ' '.repeat(column - widths[i]!) + plain(decodeEntities(description));
      if (mark) {
        const y = i * rowSpacing;
        const left = gutter(r.node).length;
        if (highlighted(r.node)) mark(0, y, left, { role: 'series', series: 0 });
        markConnectors(mark, left, y, r.prefix, roomy ? r.above : '');
        markName(mark, r.text.slice(r.prefix.length), layout?.rows[i + 1]?.label, {
          x: left + r.prefix.length,
          y,
          node: r.node,
          ctx,
        });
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
