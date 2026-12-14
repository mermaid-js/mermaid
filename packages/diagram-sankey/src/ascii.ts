import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions } from '@mermaid-js/core/ascii';
import { droppedFeatures, emphasised, glyphSetOf } from '@mermaid-js/shared/ascii';
import { flowRow, headings, network } from './ascii/network.ts';
import { sankeyLayoutConfig } from './config.ts';
import type { SankeyLayout } from './layout/types.ts';
import type { SankeyModel } from './model.ts';

/** Draw links from the source rail to the target rail. Parallel rows keep separate ports. */
export function ascii(_model: SankeyModel, layout: SankeyLayout, ctx: TextRenderContext): string {
  const config = sankeyLayoutConfig(ctx.config.sankey);
  const dropped = droppedFeatures(
    { style: 'node and link colors or label outlines', emphasis: 'label emphasis' },
    {}
  );
  for (const node of layout.nodes) {
    if (config.nodeColors.has(node.id) || layout.labelStyle === 'outlined')
      dropped.add('style', node.ast);
    if (emphasised(node.label.text)) dropped.add('emphasis', node.ast);
  }
  if (layout.linkColor !== 'gradient') {
    for (const link of layout.links) dropped.add('style', link.ast);
  }
  for (const w of dropped.warnings(ctx.ast)) ctx.warn(w);
  const values = layout.links.map((link) => `${config.prefix}${link.flow}${config.suffix}`);
  const { maxWidth } = asciiOptions(ctx.config);
  let net = network(layout, values, false);
  if (maxWidth !== undefined && net.width > maxWidth) net = network(layout, values, true);
  const glyph = glyphSetOf(ctx.config);
  const lines = headings(net.stations);
  for (const link of layout.links) lines.push(flowRow(net, link, glyph));
  if (net.legend.length) lines.push('', ...net.legend);
  return lines.join('\n');
}
