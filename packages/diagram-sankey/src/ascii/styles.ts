import type { StyledTextRun, TextRenderContext } from '@mermaid-js/core';
import { cellWidth, hasAuthoredDiagramOption } from '@mermaid-js/core/ascii';
import { Style } from '@mermaid-js/core/text';
import { parseColor } from '@mermaid-js/core/theme';
import { runCellWidths } from '@mermaid-js/shared/ascii/labels';
import { droppedFeatures } from '@mermaid-js/shared/ascii';
import type { SankeyLayoutConfig } from '../config.ts';
import type { SankeyLayout, SankeyLinkLayout, SankeyNodeLayout } from '../layout/types.ts';
import { keyName, type Network } from './network.ts';

export type Mark = NonNullable<TextRenderContext['styleCells']>;
type Owner = Omit<StyledTextRun, 'text'>;

function literal(value?: string): string | undefined {
  return value && parseColor(value) ? value : undefined;
}

function ink(link: SankeyLinkLayout, mode: SankeyLayout['linkColor']): string | undefined {
  if (mode === 'source') return literal(link.sourceFill);
  if (mode === 'target') return literal(link.targetFill);
  if (mode === 'gradient') return undefined;
  return literal(mode);
}

function droppedNodeStyle(
  node: SankeyNodeLayout,
  config: SankeyLayoutConfig,
  styled: boolean
): boolean {
  const color = config.nodeColors.get(node.id);
  return config.labelStyle === 'outlined' || (color !== undefined && (!styled || !literal(color)));
}

/** A built-in gradient is implicit. An explicit one is a style the glyphs cannot show. */
function hasLinkStyle(layout: SankeyLayout, ctx: TextRenderContext): boolean {
  return (
    layout.linkColor !== 'gradient' ||
    (ctx.config.sankey?.linkColor === 'gradient' &&
      hasAuthoredDiagramOption(ctx.config, 'linkColor'))
  );
}

export function warnDropped(
  layout: SankeyLayout,
  config: SankeyLayoutConfig,
  ctx: TextRenderContext
): void {
  const dropped = droppedFeatures(
    { style: 'node and link colors or label outlines', emphasis: 'label formatting' },
    {}
  );
  const styled = ctx.styleCells !== undefined;
  const represented = styled ? Style.Bold | Style.Italic : 0;
  for (const n of layout.nodes) {
    if (droppedNodeStyle(n, config, styled)) dropped.add('style', n.ast);
    if (n.label.text.lines.some((line) => line.some((run) => (run.style & ~represented) !== 0)))
      dropped.add('emphasis', n.ast);
  }
  if (hasLinkStyle(layout, ctx)) {
    for (const link of layout.links) {
      if (!(styled && ink(link, layout.linkColor))) dropped.add('style', link.ast);
    }
  }
  for (const warning of dropped.warnings(ctx.ast)) ctx.warn(warning);
}

function markLabel(node: SankeyNodeLayout, owner: Owner, x: number, y: number, mark: Mark): void {
  for (const [i, runs] of node.label.text.lines.entries()) {
    let col = x;
    const widths = runCellWidths(runs);
    for (const [j, run] of runs.entries()) {
      const width = widths[j]!;
      const bold = (run.style & Style.Bold) !== 0;
      const italic = (run.style & Style.Italic) !== 0;
      const style =
        bold || italic
          ? { ...owner.style, ...(bold && { bold }), ...(italic && { italic }) }
          : owner.style;
      mark(col, y + i, width, { ...owner, ...(style && { style }) });
      col += width;
    }
  }
}

function labelOwner(node: SankeyNodeLayout, config: SankeyLayoutConfig): Owner {
  const background = literal(config.nodeColors.get(node.id));
  return { role: 'label', series: node.index, ...(background && { style: { background } }) };
}

function linkOwner(link: SankeyLinkLayout, mode: SankeyLayout['linkColor']): Owner {
  const color = ink(link, mode);
  return { role: 'label', series: link.index, ...(color && { style: { foreground: color } }) };
}

/** Mark the cells at their layout coordinates, including each line of a keyed label. */
export function styleNetwork(
  net: Network,
  layout: SankeyLayout,
  config: SankeyLayoutConfig,
  height: number,
  mark: Mark
): void {
  const keyedNodes = new Set(net.legend.filter((k) => k.kind === 'node').map((k) => k.index));
  const links = layout.links.map((link) => linkOwner(link, layout.linkColor));
  const owners = layout.nodes.map((n) => labelOwner(n, config));
  for (const node of layout.nodes) {
    const s = net.byIndex[node.index]!;
    if (keyedNodes.has(node.index))
      mark(s.x, height - 1, cellWidth(s.lines[0]!), owners[node.index]!);
    else markLabel(node, owners[node.index]!, s.x, height - s.lines.length, mark);
  }
  for (const link of layout.links) {
    const y = height + link.index;
    const from = net.byIndex[link.source]!.x;
    const to = net.byIndex[link.target]!.x;
    const owner = links[link.index]!;
    mark(from + 1, y, to - from - 1, { ...owner, role: 'connector' });
    mark(from + 2, y, cellWidth(net.quantities[link.index]!), owner);
    net.byIndex.forEach((s, i) => {
      if (s.lastLink >= link.index && (s.x <= from || s.x >= to)) {
        mark(s.x, y, 1, { ...owners[i]!, role: 'fill' });
      }
    });
  }
  let y = height + layout.links.length + 1;
  for (const key of net.legend) {
    const owner: Owner = key.kind === 'node' ? owners[key.index]! : links[key.index]!;
    const x = keyName(key).length + 2;
    mark(0, y, x - 2, owner);
    if (key.kind === 'node') {
      markLabel(layout.nodes[key.index]!, owner, x, y, mark);
    } else {
      key.text.split('\n').forEach((line, i) => mark(x, y + i, cellWidth(line), owner));
    }
    y += key.text.split('\n').length;
  }
}
