import type { StyledTextRun, TextRole } from '@mermaid-js/core';
import { cellWidth, type Canvas, type CellRect } from '@mermaid-js/core/ascii';
import type { CheckedStyle } from '@mermaid-js/core/svg';
import { Style, type MeasuredLabel } from '@mermaid-js/core/text';
import { parseColor } from '@mermaid-js/core/theme';

const color = (value: unknown) =>
  typeof value === 'string' && parseColor(value) ? value : undefined;

export function ownerFor(
  role: TextRole,
  checked?: CheckedStyle,
  bits = 0
): Omit<StyledTextRun, 'text'> {
  const label = role === 'label';
  const foreground = color(label ? checked?.text.fill : checked?.shape.stroke);
  const background = role === 'fill' || label ? color(checked?.shape.fill) : undefined;
  const weight = checked?.text['font-weight'];
  const bold =
    label &&
    (weight === undefined
      ? Boolean(bits & Style.Bold)
      : weight === 'bold' || String(weight) === '700');
  const slant = checked?.text['font-style'];
  const italic = label && (slant === undefined ? Boolean(bits & Style.Italic) : slant === 'italic');
  return {
    role,
    ...(foreground || background || bold || italic
      ? {
          style: {
            ...(foreground && { foreground }),
            ...(background && { background }),
            ...(bold && { bold }),
            ...(italic && { italic }),
          },
        }
      : {}),
  };
}

export function partiallyStyled(checked: CheckedStyle, edge: boolean): boolean {
  return (
    Object.entries(checked.shape).some(
      ([key, value]) => (key !== 'stroke' && (edge || key !== 'fill')) || !color(value)
    ) ||
    Object.entries(checked.text).some(([key, value]) => {
      if (key === 'fill') return !color(value);
      return !(
        (key === 'font-weight' && ['bold', 'normal', '400', '700'].includes(String(value))) ||
        (key === 'font-style' && ['italic', 'normal'].includes(String(value)))
      );
    })
  );
}

export function boxOwnership(
  canvas: Canvas,
  checked: CheckedStyle | undefined,
  rect: CellRect
): void {
  const owners = canvas.ownership;
  if (!owners) return;
  const fill = ownerFor('fill', checked);
  for (let y = rect.y + 1; y < rect.y + rect.height - 1; y++)
    owners.mark(rect.x + 1, y, rect.width - 2, fill);
  owners.owner = ownerFor('border', checked);
}

export function labelOwnership(
  canvas: Canvas,
  label: MeasuredLabel,
  x: number,
  y: number,
  width: number,
  {
    style,
    leftAligned,
    centerLines,
  }: { style?: CheckedStyle | undefined; leftAligned?: boolean; centerLines?: boolean } = {}
): void {
  if (!canvas.ownership) return;
  label.lines.forEach((runs, i) => {
    let col =
      label.left && !centerLines
        ? x + Math.floor((width - label.width) / 2) + (label.indents[i] ?? 0)
        : x + Math.floor((width - (label.widths[i] ?? 0)) / 2);
    if (leftAligned) col = x;
    for (const run of runs) {
      const cells = cellWidth(run.text);
      canvas.ownership?.mark(col, y + i, cells, ownerFor('label', style, run.style));
      col += cells;
    }
  });
}
