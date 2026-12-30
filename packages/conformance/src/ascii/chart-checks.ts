import { cellMeasurer, graphemes } from '@mermaid-js/core/ascii';
import { inlineSpans, layoutLabel, type MeasuredLabel } from '@mermaid-js/core/text';
import { readLabel } from '@mermaid-js/core/text/markdown-warning';
import type { Prepared } from 'mermaid';

export const labelLines = (label: MeasuredLabel): string[] =>
  label.lines.map((line) => line.map((r) => r.text).join(''));
/** Read an author label as text output does, links as their text, without the pixel layout's clipping or wrapping. */
export function sourceLabel(
  text: string,
  markdown: boolean | undefined,
  prepared: Prepared
): string[] {
  const warn = (): void => undefined;
  const source = readLabel(text, { markdown }, { config: prepared.config, warn });
  return labelLines(
    layoutLabel(
      source.text,
      { family: 'monospace', size: 1, weight: 400 },
      Infinity,
      cellMeasurer,
      { ...source, inline: inlineSpans([], warn, 'ascii') }
    )
  );
}
/** Preserve terminal cell offsets when assertions index a row with wide graphemes. */
export function cells(row: string): string[] {
  return graphemes(row).flatMap((g) =>
    g.width ? [g.text, ...Array<string>(g.width - 1).fill('')] : []
  );
}

/** Interior labels are surrounded by the two walls of their tile at their own row. */
export function tileBox(
  rows: string[],
  name: string,
  wall: string
): { x: number; y: number; right: number; bottom: number } | undefined {
  for (const [y, row] of rows.entries()) {
    if (!row.trimStart().startsWith(wall)) continue;
    const label = row.indexOf(wall + name);
    if (label < 0) continue;
    const x = cells(row.slice(0, label)).length;
    const right = cells(row).indexOf(wall, x + 1);
    let bottom = y;
    while (bottom + 1 < rows.length && cells(rows[bottom + 1]!)[x] === wall) bottom++;
    return { x, y, right, bottom };
  }
  return undefined;
}
