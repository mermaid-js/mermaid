import { cellWidth, checkCellWork, type GlyphSet } from '@mermaid-js/core/ascii';
import type { SankeyLayout, SankeyLinkLayout } from '../layout/types.ts';

export interface Station {
  readonly lines: readonly string[];
  readonly x: number;
  lastLink: number;
}

export interface Key {
  readonly kind: 'node' | 'link';
  readonly index: number;
  readonly text: string;
}

export const keyName = (key: Key): string =>
  (key.kind === 'node' ? 'N' : 'L') + String(key.index + 1);

export interface Network {
  readonly stations: readonly Station[];
  readonly byIndex: readonly Station[];
  readonly quantities: readonly string[];
  readonly legend: readonly Key[];
  readonly width: number;
  readonly headingRows: number;
}

function keyed(key: Key, compact: boolean, legend: Key[]): string {
  const name = keyName(key);
  const multilineQuantity = key.kind === 'link' && key.text.includes('\n');
  if (!multilineQuantity && (!compact || name.length >= cellWidth(key.text))) return key.text;
  legend.push(key);
  return name;
}

/** Lay out one rail per node, in the existing layout's layer order. Model indices own keys. */
export function network(
  layout: SankeyLayout,
  values: readonly string[],
  compact: boolean
): Network {
  const legend: Key[] = [];
  const labels = layout.nodes.map((n) => {
    const text = n.label.text.lines.map((line) => line.map((run) => run.text).join('')).join('\n');
    return keyed({ kind: 'node', index: n.index, text }, compact, legend).split('\n');
  });
  const quantities = values.map((text, index) =>
    keyed({ kind: 'link', index, text }, compact, legend)
  );
  // Leave the quantity, a stroke on either side and an arrowhead before the next rail.
  const widths = labels.map((lines) => lines.reduce((w, line) => Math.max(w, cellWidth(line)), 1));
  const pitches = widths.map((width) => width + 1);
  for (const link of layout.links) {
    pitches[link.source] = Math.max(pitches[link.source]!, 5 + cellWidth(quantities[link.index]!));
  }
  let x = 0;
  let width = 0;
  const byIndex: Station[] = [];
  const stations = [...layout.nodes]
    .sort((a, b) => a.layer - b.layer || a.index - b.index)
    .map((n) => {
      const lines = labels[n.index]!;
      const station = { x, lines, lastLink: -1 };
      byIndex[n.index] = station;
      width = x + widths[n.index]!;
      x += pitches[n.index]!;
      return station;
    });
  for (const link of layout.links) {
    byIndex[link.source]!.lastLink = link.index;
    byIndex[link.target]!.lastLink = link.index;
  }
  const headingRows = labels.reduce((height, lines) => Math.max(height, lines.length), 0);
  return { stations, byIndex, quantities, legend, width, headingRows };
}

/** Check the rail grid and the separately sized legend rows before drawing or marking cells. */
export function checkNetworkWork(net: Network, links: number, max: number): void {
  let work = net.width * (net.headingRows + links) + (net.legend.length ? 1 : 0);
  checkCellWork(work, max);
  for (const key of net.legend) {
    const indent = keyName(key).length + 2;
    for (const line of key.text.split('\n')) {
      work += indent + cellWidth(line);
      checkCellWork(work, max);
    }
  }
}

export function headings({ stations, headingRows: height }: Network): string[] {
  return Array.from({ length: height }, (_, i) => {
    let line = '';
    let end = 0;
    for (const s of stations) {
      const label = s.lines[i - height + s.lines.length];
      if (!label) continue;
      line += ' '.repeat(s.x - end) + label;
      end = s.x + cellWidth(label);
    }
    return line.trimEnd();
  });
}

/** Only the two endpoints join a rail. A crossing keeps both paths continuous. */
export function flowRow(net: Network, link: SankeyLinkLayout, glyph: GlyphSet): string {
  const { h, v, bl, br } = glyph.solid;
  const crossing = glyph.name === 'unicode' ? '╪' : 'x';
  const from = net.byIndex[link.source]!;
  const to = net.byIndex[link.target]!;
  const quantity = net.quantities[link.index]!;
  const target = to.lastLink === link.index ? br : glyph.tee.left;
  const source = (from.lastLink === link.index ? bl : glyph.tee.right) + h + quantity;
  let end = 0;
  let row = '';
  for (const s of net.stations) {
    if (s.lastLink < link.index) continue;
    const gap = s.x - end;
    end = s.x + 1;
    if (s === from) {
      row += ' '.repeat(gap) + source;
      end += 1 + cellWidth(quantity);
      continue;
    }
    if (s === to) {
      row += h.repeat(gap - 1) + glyph.head.right + target;
      continue;
    }
    const onLink = from.x < s.x && s.x < to.x;
    row += onLink ? h.repeat(gap) + crossing : ' '.repeat(gap) + v;
  }
  return row;
}
