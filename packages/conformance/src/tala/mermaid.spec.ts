/**
 * Mermaid cases for the TALA port (#1466, #1479): flowchart fixtures drawn with `layout: tala`,
 * which since #1479 is TALA's own layout.
 *
 * - Every flowchart fixture of the PR tiers is laid out by TALA and passes v13's layout
 *   invariants (`validateLayout`): no node overlap, groups around their members, edge ends on
 *   their boxes, labels clear of nodes and inside the drawing. Each edge end also lies on the
 *   outline the node draws, read from the SVG (D785).
 * - The adapter's in pass, written as TALA's graph JSON, is the input the Go oracle reads to
 *   make Mermaid goldens (#1480). `mermaid/generated/*.input.json` pins it for three fixtures; see
 *   README.md for how those files were checked with the oracle.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import { toTala } from '@mermaid-js/layout-tala/adapter';
import { createMermaid } from 'mermaid';
import { arrowheadGapOf, drawnOf, endOffOutline } from '../flowchart-drawn.ts';
import { marshal, serialize, unmarshal } from './graphjson/index.ts';
import { fixturesOf, fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';
import type { TalaRender } from './harness/mermaid-graphs.ts';

const MERMAID = join(import.meta.dirname, 'mermaid', 'generated');

/**
 * The edge ends of `svg` that lie more than 1 px off the outline their node draws, as
 * `<edge index>@<source|target>`. Ends at groups are not counted.
 */
function endsOffOutline(svg: string, gap: number): Set<string> {
  const drawn = drawnOf(svg);
  const off = new Set<string>();
  for (const [index, e] of drawn.edges.entries()) {
    for (const atSource of [true, false]) {
      const distance = endOffOutline(drawn, e, gap, atSource);
      if (distance !== undefined && distance > 1)
        off.add(`${index} ${e.from}>${e.to}@${atSource ? 'source' : 'target'}`);
    }
  }
  return off;
}

/**
 * The ends `layout: tala` leaves off the drawn outline that the default layout (`layered`)
 * puts on it. The outline reader does not read every arrowhead (circle, cross) or every shape
 * (icons, the ellipse); an end it cannot read is off under both layouts and is not counted.
 */
async function talaEndsOff(text: string, talaSvg: string): Promise<string[]> {
  const gap = await arrowheadGapOf(text);
  const mermaid = createMermaid();
  mermaid.initialize({ deterministic: true });
  const layered = endsOffOutline((await mermaid.render('d', text)).svg, gap);
  return [...endsOffOutline(talaSvg, gap)].filter((end) => !layered.has(end));
}

/** The fixtures whose adapter output is pinned, and the file each is pinned in. */
const PINNED = [
  ['baseline/subgraphs/nested.mmd', 'subgraphs-nested'],
  ['baseline/subgraphs/own-direction.mmd', 'subgraphs-own-direction'],
  ['baseline/edges/self-loops-and-multi.mmd', 'edges-self-loops-and-multi'],
] as const;

describe('flowchart with layout: tala', () => {
  const fixtures = fixturesOf('flowchart', ['pr-check', 'baseline']);

  it('has fixtures to check', () => {
    expect(fixtures.length).toBeGreaterThan(100);
  });

  // Each fixture is rendered in its own test: TALA runs three seeds and the trials of the one
  // it selects, so a larger fixture takes seconds. The last test reads what they left.
  const renders = new Map<string, TalaRender>();
  const TIMEOUT = 120_000;

  it.each(fixtures)(
    '%s is laid out and valid',
    async (file) => {
      const text = fixtureText('flowchart', file);
      const render = await renderWithTala(text);
      renders.set(file, render);
      expect(render.warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
      // Every edge end lies on the outline the node draws (D785): on a node TALA grew, and on
      // a shape whose outline differs from TALA's (a stadium laid out as an oval).
      if (render.laid.length > 0) expect(await talaEndsOff(text, render.svg)).toEqual([]);
      for (const { graph, model } of render.laid) {
        expect(validateLayout(graph, model)).toEqual([]);
        expect([...model.nodes.keys()]).toEqual(graph.nodes.map((n) => n.id));
        expect([...model.edges.keys()].sort()).toEqual(graph.edges.map((e) => e.id).sort());
      }
    },
    TIMEOUT
  );

  it('lays out all of them but the few that name another layout', () => {
    const laid = fixtures.filter((file) => (renders.get(file)?.laid.length ?? 0) > 0);
    expect(laid.length).toBeGreaterThan(fixtures.length - 10);
  });
});

describe("the adapter's graphs as TALA graph JSON", () => {
  it.each(PINNED)('%s is the pinned oracle input', async (file, name) => {
    const { laid } = await renderWithTala(fixtureText('flowchart', file));
    expect(laid).toHaveLength(1);
    const graph = toTala((laid[0] as (typeof laid)[number]).graph).graph;
    const text = `${marshal(graph, 2)}\n`;
    await expect(text).toMatchFileSnapshot(join(MERMAID, `${name}.input.json`));
    // It is graph JSON: it reads back to the same graph.
    expect(serialize(unmarshal(text))).toStrictEqual(serialize(graph));
  });
});
