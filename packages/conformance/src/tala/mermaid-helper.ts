// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Shared shape-table check helper for the TALA flowchart conformance specs (#1480, D785).
 * Split across `mermaid-shapes-*.spec.ts` so CI unit shards run the shape matrix in parallel.
 */
import { describe, expect, it } from 'vitest';
import { hasTalaShape } from '@mermaid-js/layout-tala/adapter';
import { shapeNames } from '@mermaid-js/diagram-flowchart/testing';
import { arrowheadGapOf, drawnOf, endOffOutline } from '../flowchart-drawn.ts';
import { renderWithTala } from './harness/mermaid-graphs.ts';

/**
 * Graphs that bring edges to the node `A` from every side, and in the last one grow it (#1480,
 * review of #1510): TALA puts an end anywhere along a side, not only where `layered` spreads them.
 */
const HUBS = [
  (shape: string, dir: string): string =>
    `flowchart ${dir}\n  A@{ shape: ${shape}, label: "Label here" }\n  A --> B & C & D\n  B --> C --> D --> A\n  B --> A\n  C --> A\n  A -- lbl --> D\n`,
  (shape: string, dir: string): string =>
    `flowchart ${dir}\n  A@{ shape: ${shape}, label: "Label here" }\n  A --> A\n  A --> B\n  A -- again --> B\n  B -.-> A\n  A --> C\n`,
];

/**
 * The shapes whose ends are allowed further than 1 px off the outline the reader measures, each
 * with the most and why. Every other shape's ends lie within 1 px of the outline it draws.
 */
const KNOWN: Readonly<Record<string, { px: number; why: string }>> = {
  // `bang` stops an end on the polygon through its spikes' tips, so an arrowhead never reaches
  // into a notch (its own inset, by design, within the span `layered` uses); the reader measures
  // to the notches, which are 18% of the radius deep: up to 14.4 px on a box TALA grew to 160 px.
  // `layered` misses by the same: 1.2 to 6.3 px on `baseline/shapes/bang.mmd`.
  bang: { px: 15, why: 'ends on the hull of the spikes, by design, as under layered' },
  // `anchor` draws nothing: there is no outline to measure, and every end meets its 2 px box.
  anchor: { px: Infinity, why: 'draws nothing' },
};

/** The ends at `A` of `svg`, each with how far it is off the outline `A` draws. */
async function endsAtA(text: string, svg: string): Promise<{ end: string; off: number }[]> {
  const gap = await arrowheadGapOf(text);
  const drawn = drawnOf(svg);
  const out: { end: string; off: number }[] = [];
  for (const [index, e] of drawn.edges.entries()) {
    for (const atSource of [true, false]) {
      if ((atSource ? e.from : e.to) !== 'A') continue;
      const off = endOffOutline(drawn, e, gap, atSource) ?? Infinity;
      out.push({ end: `${index} ${e.from}>${e.to}@${atSource ? 'source' : 'target'}`, off });
    }
  }
  return out;
}

async function assertHubShape(
  name: string,
  hub: (shape: string, dir: string) => string,
  dir: string
): Promise<void> {
  const text = hub(name, dir);
  const { laid, warnings, svg } = await renderWithTala(text);
  expect(warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
  for (const { graph } of laid) {
    for (const n of graph.nodes) expect(hasTalaShape(n.shape ?? ''), n.shape).toBe(true);
  }
  const shape = laid[0]?.graph.nodes.find((n) => n.id === 'A')?.shape ?? '';
  const allowed = KNOWN[shape]?.px ?? 1;
  const off = (await endsAtA(text, svg)).filter((e) => e.off > allowed);
  expect(off, `${dir}: ${text}`).toEqual([]);
}

/**
 * Registers the shape-table check for slice `sliceIndex` of `sliceCount` across `shapeNames()`.
 * Each `@{ shape }` name is drawn with TALA: the shape the flowchart hands its layout has a row
 * in the adapter's table, so no v13 shape falls back to a rectangle unseen; and every edge end
 * at it, from every side and on a node TALA grew, lies on the outline it draws.
 */
export function registerShapeTableSlice(sliceIndex: number, sliceCount: number): void {
  const shapes = shapeNames().filter((_, i) => i % sliceCount === sliceIndex);
  describe(`the shape table (${sliceIndex + 1}/${sliceCount})`, () => {
    it.each(shapes)(
      'maps %s, and ends every edge on its drawn outline',
      async (name) => {
        for (const hub of HUBS) {
          for (const dir of ['TD', 'LR', 'BT', 'RL']) await assertHubShape(name, hub, dir);
        }
      },
      60_000
    );
  });
}
