import type { TextRenderContext } from '@mermaid-js/core';
import { cellWidth } from '@mermaid-js/core/ascii';
import { layoutLabel, type MeasuredLabel, Style } from '@mermaid-js/core/text';
import { readArchitectureLabel } from '../label.ts';
import type { ArchitectureLayout } from '../layout/layout.ts';
import type { ArchitectureModel } from '../model.ts';

export interface LabelRun {
  readonly text: string;
  readonly unsupported?: boolean;
  readonly style?: { bold?: boolean; italic?: boolean };
}
export type Lines = readonly (readonly LabelRun[])[];

export function labelLines(label?: MeasuredLabel): Lines {
  return (
    label?.lines.map((runs) =>
      runs.map((r) => {
        const bold = (r.style & Style.Bold) !== 0;
        const italic = (r.style & Style.Italic) !== 0;
        return {
          text: r.text,
          ...(r.style & ~(Style.Bold | Style.Italic | Style.Mono) ? { unsupported: true } : {}),
          ...(bold || italic
            ? { style: { ...(bold && { bold }), ...(italic && { italic }) } }
            : {}),
        };
      })
    ) ?? []
  );
}

export const literal = (text: string): LabelRun[] => [{ text }];
export const lineWidth = (line: readonly LabelRun[]): number =>
  cellWidth(line.map((r) => r.text).join(''));
export const widthOf = (lines: Lines): number =>
  lines.reduce((w, line) => Math.max(w, lineWidth(line)), 0);

function identity(id: string, label?: MeasuredLabel): Lines {
  const title = labelLines(label);
  if (!title.length || (title.length === 1 && title[0]!.map((r) => r.text).join('') === id))
    return [title[0] ?? literal(id)];
  return [literal(id), ...title];
}

export interface Labels {
  labels: Map<string, Lines>;
  edgeLabels: Lines[];
}

export function labelsOf(
  model: ArchitectureModel,
  layout: ArchitectureLayout,
  ctx: TextRenderContext
): Labels {
  const { nodes, groups, edges, font } = layout.architecture;
  const labels = new Map<string, Lines>();
  for (const [i, service] of model.services.entries()) {
    const title = identity(service.id, nodes[i]!.label);
    if (!service.iconText) {
      labels.set(service.id, title);
      continue;
    }
    const source = readArchitectureLabel(service.iconText, service.iconTextMarkdown, ctx);
    const icon = layoutLabel(source.text, font, Infinity, ctx.measurer, {
      ...source,
      inline: ctx.inline,
    });
    labels.set(service.id, [...labelLines(icon), ...title]);
  }
  for (const g of groups) labels.set(g.id, identity(g.id, g.label));
  return { labels, edgeLabels: edges.map((e) => labelLines(e.label)) };
}
