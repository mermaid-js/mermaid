import type { RenderContext } from '@mermaid-js/core';
import { layoutLabel } from '@mermaid-js/core/text';
import type { FontKey, MeasuredLabel } from '@mermaid-js/core/text';
import { bowtieLabelSource } from './label-source.ts';
import type { BowtieModel, BowtieNode, BowtieNodeKind, BowtiePath } from './model.ts';

export const BOWTIE_METRICS = {
  padding: 20,
  inset: 16,
  gap: 40,
  rowGap: 32,
  labelWidth: 220,
  minWidth: 180,
} as const;

type BowtieMetrics = Readonly<Record<keyof typeof BOWTIE_METRICS, number>>;

/** Custom layouts use a package-local table for each unit profile (ADR-13, D108). */
const CELL_METRICS: BowtieMetrics = {
  padding: 1,
  inset: 1,
  gap: 4,
  rowGap: 2,
  labelWidth: 28,
  minWidth: 22,
};

export const KIND_LABELS: Readonly<Record<BowtieNodeKind, string>> = {
  hazard: 'Hazard context',
  topEvent: 'Top event',
  threat: 'Threat',
  preventiveBarrier: 'Preventive barrier',
  mitigativeBarrier: 'Mitigative barrier',
  consequence: 'Consequence',
};

export interface BowtieBox {
  readonly node: BowtieNode;
  readonly label: MeasuredLabel;
  readonly heading: MeasuredLabel;
  readonly width: number;
  readonly height: number;
  readonly x: number;
  readonly y: number;
}

export interface BowtieLink {
  readonly ast: string;
  readonly from: BowtieBox;
  readonly to: BowtieBox;
  readonly bend: number;
}

export interface BowtieLayout {
  readonly boxes: readonly BowtieBox[];
  readonly links: readonly BowtieLink[];
  readonly hazard: BowtieBox | undefined;
  readonly top: BowtieBox | undefined;
  readonly title: MeasuredLabel | undefined;
  readonly width: number;
  readonly height: number;
  readonly font: FontKey;
  readonly headingFont: FontKey;
}

export type BowtieLayoutContext = Pick<
  RenderContext,
  'measurer' | 'units' | 'theme' | 'inline' | 'config' | 'warn'
>;
type MeasuredNode = Omit<BowtieBox, 'x' | 'y'>;

function measuredNodes(
  model: BowtieModel,
  ctx: BowtieLayoutContext,
  font: FontKey,
  small: FontKey,
  m: BowtieMetrics
): Map<string, MeasuredNode> {
  const nodes = new Map<string, MeasuredNode>();
  for (const node of model.nodes) {
    const source = bowtieLabelSource(node.label, node.markdown, ctx);
    const options = ctx.inline
      ? { inline: ctx.inline, role: 'node' as const }
      : { role: 'node' as const };
    const label = layoutLabel(source.text, font, m.labelWidth, ctx.measurer, {
      ...options,
      ...source,
    });
    const heading = layoutLabel(KIND_LABELS[node.kind], small, m.labelWidth, ctx.measurer);
    const width = Math.max(m.minWidth, Math.max(label.width, heading.width) + 2 * m.inset);
    const height = label.height + heading.height + 3 * m.inset;
    nodes.set(node.id, { node, label, heading, width, height });
  }
  return nodes;
}

function titleLabel(
  model: BowtieModel,
  ctx: BowtieLayoutContext,
  font: FontKey,
  width: number
): MeasuredLabel | undefined {
  if (model.title === undefined) return undefined;
  const source = bowtieLabelSource(model.title, model.titleMarkdown, ctx);
  const inline = ctx.inline ? { inline: ctx.inline } : {};
  return layoutLabel(source.text, font, width, ctx.measurer, { ...source, ...inline });
}

function columnCount(paths: readonly BowtiePath[]): number {
  let count = 1;
  for (const path of paths) count = Math.max(count, path.nodes.length - 1);
  return count;
}

/** Keep endpoints at the outside edge and serial barriers next to the top event. */
function pathColumn(side: 'left' | 'right', columns: number, count: number, index: number): number {
  if (side === 'left') return index === 0 ? 0 : columns - count + index;
  return index === count - 1 ? columns - 1 : index;
}

function sideBoxes(
  paths: readonly BowtiePath[],
  measured: ReadonlyMap<string, MeasuredNode>,
  side: 'left' | 'right',
  columns: number,
  place: {
    readonly startX: number;
    readonly topY: number;
    readonly pitch: number;
    readonly row: number;
    readonly rows: number;
    readonly cellWidth: number;
  }
): BowtieBox[] {
  const boxes: BowtieBox[] = [];
  for (const [row, path] of paths.entries()) {
    const ids = side === 'left' ? path.nodes.slice(0, -1) : path.nodes.slice(1);
    const centerY = place.topY + (row + (place.rows - paths.length) / 2 + 0.5) * place.row;
    for (const [index, id] of ids.entries()) {
      const node = measured.get(id);
      if (!node) continue;
      const column = pathColumn(side, columns, ids.length, index);
      boxes.push({
        ...node,
        x: place.startX + column * place.pitch + (place.cellWidth - node.width) / 2,
        y: centerY - node.height / 2,
      });
    }
  }
  return boxes;
}

function pathLinks(
  paths: readonly BowtiePath[],
  boxes: ReadonlyMap<string, BowtieBox>,
  top: BowtieBox | undefined,
  gap: number
): BowtieLink[] {
  const links: BowtieLink[] = [];
  for (const path of paths) {
    for (let index = 1; index < path.nodes.length; index++) {
      const from = boxes.get(path.nodes[index - 1] ?? '');
      const to = boxes.get(path.nodes[index] ?? '');
      if (!from || !to) continue;
      const bend = from === top ? from.x + from.width + gap / 2 : to.x - gap / 2;
      links.push({ ast: path.ast, from, to, bend });
    }
  }
  return links;
}

/** Each independent path has a row; ordered barriers have separate measured columns. */
export function layoutBowtie(model: BowtieModel, ctx: BowtieLayoutContext): BowtieLayout {
  const m = ctx.units.id === 'cell' ? CELL_METRICS : BOWTIE_METRICS;
  const font: FontKey = {
    family: ctx.theme.value('fontFamily'),
    size: ctx.theme.number('fontSize'),
    weight: 400,
  };
  const headingFont: FontKey = { ...font, size: font.size * 0.8, weight: 700 };
  const measured = measuredNodes(model, ctx, font, headingFont, m);
  let cellWidth: number = m.minWidth;
  let maxHeight = 0;
  for (const node of measured.values()) {
    cellWidth = Math.max(cellWidth, node.width);
    maxHeight = Math.max(maxHeight, node.height);
  }
  const left = model.paths.filter((path) => path.kind === 'threatPath');
  const right = model.paths.filter((path) => path.kind === 'consequencePath');
  const leftColumns = columnCount(left);
  const rightColumns = columnCount(right);
  const pitch = cellWidth + m.gap;
  const diagramWidth = 2 * m.padding + (leftColumns + rightColumns + 1) * pitch - m.gap;
  const title = titleLabel(model, ctx, font, diagramWidth - 2 * m.padding);
  const width = Math.max(diagramWidth, (title?.width ?? 0) + 2 * m.padding);
  const startX = m.padding + (width - diagramWidth) / 2;
  const titleHeight = title ? title.height + m.padding : 0;
  const context = [...measured.values()].find((node) => node.node.kind === 'hazard');
  const event = [...measured.values()].find((node) => node.node.kind === 'topEvent');
  const centerX = startX + leftColumns * pitch + cellWidth / 2;
  const hazard = context && {
    ...context,
    x: centerX - context.width / 2,
    y: m.padding + titleHeight,
  };
  const topY = m.padding + titleHeight + (context?.height ?? 0) + m.gap;
  const row = maxHeight + m.rowGap;
  const rows = Math.max(left.length, right.length, 1);
  const top = event && {
    ...event,
    x: centerX - event.width / 2,
    y: topY + (rows * row) / 2 - event.height / 2,
  };
  const place = { topY, pitch, row, rows, cellWidth };
  const boxes = [
    ...sideBoxes(left, measured, 'left', leftColumns, { ...place, startX }),
    ...(hazard ? [hazard] : []),
    ...(top ? [top] : []),
    ...sideBoxes(right, measured, 'right', rightColumns, {
      ...place,
      startX: startX + (leftColumns + 1) * pitch,
    }),
  ];
  return {
    boxes,
    links: pathLinks(model.paths, new Map(boxes.map((box) => [box.node.id, box])), top, m.gap),
    hazard,
    top,
    title,
    width,
    height: topY + rows * row + m.padding,
    font,
    headingFont,
  };
}
