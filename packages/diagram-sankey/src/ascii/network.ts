import { cellWidth, type GlyphSet } from '@mermaid-js/core/ascii';
import type { SankeyLayout, SankeyLinkLayout } from '../layout/types.ts';

interface Station {
  readonly lines: readonly string[];
  readonly x: number;
  lastLink: number;
}

export interface Network {
  readonly stations: readonly Station[];
  readonly byIndex: readonly Station[];
  readonly quantities: readonly string[];
  readonly legend: readonly string[];
  readonly width: number;
}

function keyed(text: string, key: string, compact: boolean, legend: string[]): string {
  if (!compact || cellWidth(key) >= cellWidth(text)) return text;
  legend.push(`${key}  ${text}`);
  return key;
}

/** Lay out one rail per node, in the existing layout's layer order. Model indices own keys. */
export function network(
  layout: SankeyLayout,
  values: readonly string[],
  compact: boolean
): Network {
  const legend: string[] = [];
  const labels = layout.nodes.map((n) => {
    const text = n.label.text.lines.map((line) => line.map((run) => run.text).join('')).join('\n');
    return keyed(text, `N${n.index + 1}`, compact, legend).split('\n');
  });
  const quantities = values.map((value, i) => {
    const key = `L${i + 1}`;
    if (!value.includes('\n')) return keyed(value, key, compact, legend);
    legend.push(`${key}  ${value}`);
    return key;
  });
  // Leave the quantity, a stroke on either side and an arrowhead before the next rail.
  const pitches = labels.map((lines) => Math.max(...lines.map(cellWidth)) + 1);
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
      width = x + Math.max(1, ...lines.map(cellWidth));
      x += pitches[n.index]!;
      return station;
    });
  for (const link of layout.links) {
    byIndex[link.source]!.lastLink = link.index;
    byIndex[link.target]!.lastLink = link.index;
  }
  return { stations, byIndex, quantities, legend, width };
}

export function headings(stations: readonly Station[]): string[] {
  const height = stations.reduce((h, s) => Math.max(h, s.lines.length), 0);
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
  let end = 0;
  let row = '';
  for (const s of net.stations) {
    if (s.lastLink < link.index) continue;
    const onLink = from.x < s.x && s.x <= to.x;
    const gap = s.x - end;
    if (s === to) {
      row +=
        h.repeat(gap - 1) + glyph.head.right + (s.lastLink === link.index ? br : glyph.tee.left);
    } else {
      row += (onLink ? h : ' ').repeat(gap);
      if (s === from) {
        row += (s.lastLink === link.index ? bl : glyph.tee.right) + h + quantity;
      } else {
        row += onLink ? crossing : v;
      }
    }
    end = s.x + 1 + (s === from ? 1 + cellWidth(quantity) : 0);
  }
  return row;
}
