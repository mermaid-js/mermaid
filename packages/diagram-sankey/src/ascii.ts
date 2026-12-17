import type { TextRenderContext } from '@mermaid-js/core';
import { asciiOptions, checkCellWork } from '@mermaid-js/core/ascii';
import { glyphSetOf } from '@mermaid-js/shared/ascii';
import { checkNetworkWork, flowRow, headings, keyName, network } from './ascii/network.ts';
import { styleNetwork, warnDropped } from './ascii/styles.ts';
import { sankeyLayoutConfig } from './config.ts';
import type { SankeyLayout } from './layout/types.ts';
import type { SankeyModel } from './model.ts';

/** Draw links from the source rail to the target rail. Parallel rows keep separate ports. */
export function ascii(_model: SankeyModel, layout: SankeyLayout, ctx: TextRenderContext): string {
  const config = sankeyLayoutConfig(ctx.config.sankey);
  // The same units are materialised for every link, including links moved into the legend.
  const unitLength = config.prefix.length + config.suffix.length;
  checkCellWork(unitLength * layout.links.length, ctx.limits.maxLayoutWork);
  const values = layout.links.map((link) => `${config.prefix}${link.flow}${config.suffix}`);
  const { maxWidth } = asciiOptions(ctx.config);
  let net = network(layout, values, false);
  if (maxWidth !== undefined && net.width > maxWidth) net = network(layout, values, true);
  checkNetworkWork(net, layout.links.length, ctx.limits.maxLayoutWork);
  warnDropped(layout, config, ctx);
  const glyph = glyphSetOf(ctx.config);
  const lines = headings(net);
  if (ctx.styleCells) styleNetwork(net, layout, config, lines.length, ctx.styleCells);
  for (const link of layout.links) lines.push(flowRow(net, link, glyph));
  if (net.legend.length) lines.push('');
  for (const entry of net.legend) {
    const prefix = keyName(entry) + '  ';
    const parts = entry.text.split('\n');
    parts.forEach((part, i) =>
      lines.push(((i === 0 ? prefix : ' '.repeat(prefix.length)) + part).trimEnd())
    );
  }
  return lines.join('\n');
}
