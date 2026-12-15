import { join } from 'node:path';
import { expect, it } from 'vitest';
import { cellWidth } from '@mermaid-js/core/ascii';
import type { SankeyLayout } from '@mermaid-js/diagram-sankey/testing';
import { createMermaid } from 'mermaid';
import { corpusFromDir, REPO_ROOT } from '../corpus.ts';

/** Read back the source and arrow's columns. A repeated node must connect at its own rail. */
function endpoint(rails: Map<number, number>, node: number, x: number, id: string): void {
  expect(x, id).toBeGreaterThanOrEqual(0);
  if (rails.has(node)) expect(x, id).toBe(rails.get(node));
  rails.set(node, x);
}

it.each(['ascii', 'unicode'] as const)(
  'connects each fixture link to its named nodes in %s',
  async (charset) => {
    const api = createMermaid();
    let layout: SankeyLayout;
    await api.registerPlugins([
      {
        id: 'sankey-route-check',
        postLayout: (result) => {
          layout = result.layout as SankeyLayout;
          return result;
        },
      },
    ]);
    const dir = join(REPO_ROOT, 'e2e/diagrams/sankey');
    const start = charset === 'ascii' ? /\+/u : /[└├]/u;
    const end = charset === 'ascii' ? />\+/u : /►[┘┤]/u;
    for await (const { id, source } of corpusFromDir(dir, 'sankey')) {
      const { text } = await api.render('sankey', source, { format: 'ascii', ascii: { charset } });
      const lines = text.split('\n');
      const network = layout!;
      const headings = lines.slice(0, lines.length - network.links.length);
      const rails = new Map<number, number>();
      for (const link of network.links) {
        const row = lines[headings.length + link.index]!;
        const from = row.search(start);
        const arrow = row.search(end);
        expect(from, id).toBeGreaterThanOrEqual(0);
        expect(arrow, id).toBeGreaterThan(from);
        endpoint(rails, link.source, cellWidth(row.slice(0, from)), id);
        endpoint(rails, link.target, cellWidth(row.slice(0, arrow)) + 1, id);
        expect(row.slice(from + 1, arrow), id).toContain(String(link.flow));
      }
      expect(new Set(rails.values()).size, id).toBe(network.nodes.length);
      for (const node of network.nodes) {
        const labels = node.label.text.lines;
        labels.forEach((runs, i) => {
          const label = runs.map((r) => r.text).join('');
          const heading = headings[headings.length - labels.length + i]!;
          expect(heading.slice(rails.get(node.index)).startsWith(label), id).toBe(true);
        });
      }
    }
  }
);
