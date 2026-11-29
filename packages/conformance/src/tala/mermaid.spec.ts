/**
 * Mermaid cases for the TALA port (#1466, #1479, #1480): flowchart fixtures drawn with `layout: tala`,
 * which since #1479 is TALA's own layout.
 *
 * - Every flowchart fixture of the PR tiers is laid out by TALA and passes v13's layout
 *   invariants (`validateLayout`): no node overlap, groups around their members, edge ends on
 *   their boxes, labels clear of nodes and inside the drawing. Each edge end also lies on the
 *   outline the node draws, read from the SVG (D785).
 * - The adapter's in pass, written as TALA's graph JSON, is the input the Go oracle reads to
 *   make the Mermaid goldens (#1480, D785): `tools/tala-oracle/inputs/mermaid/` pins it for the
 *   fixtures of `PINNED`, which pass the same invariants. `mermaid-goldens.spec.ts` compares the
 *   plugin with the oracle's layouts of them.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import { hasTalaShape, toTala } from '@mermaid-js/layout-tala/adapter';
import { shapeNames } from '@mermaid-js/diagram-flowchart/testing';
import { createMermaid } from 'mermaid';
import { arrowheadGapOf, drawnOf, endOffOutline } from '../flowchart-drawn.ts';
import { marshal, serialize, unmarshal } from './graphjson/index.ts';
import { fixturesOf, fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';
import type { TalaRender } from './harness/mermaid-graphs.ts';

const INPUTS = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'tools',
  'tala-oracle',
  'inputs',
  'mermaid'
);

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

/**
 * The fixtures of the Mermaid goldens (#1480, D785) and the name of each one's input. The adapter
 * writes each input to `tools/tala-oracle/inputs/mermaid/<name>.json`; the oracle lays it out as
 * D2's `Layout` does and writes `generated/mermaid/<name>.json`, which `mermaid-goldens.spec.ts`
 * compares with the plugin. Chosen for: subgraphs (nested, with their own direction, BT, RL),
 * nodes TALA grows and self-loops, every classic shape, the two PR-tier fixtures where the route
 * refinements change a route, and the branch order.
 */
const PINNED = [
  ['baseline/subgraphs/nested.mmd', 'subgraphs-nested'],
  ['baseline/subgraphs/own-direction.mmd', 'subgraphs-own-direction'],
  ['baseline/edges/self-loops-and-multi.mmd', 'edges-self-loops-and-multi'],
  ['baseline/themes/default.mmd', 'themes-default'],
  ['baseline/shapes/fork-tb.mmd', 'shapes-fork-tb'],
  ['pr-check/1-shapes-layout-default.mmd', 'shapes-classic'],
  ['visual-check/selected-shape-wrapping.mmd', 'selected-shape-wrapping'],
  ['visual-check/68-more-nested-subgraph-cases-bt.mmd', 'subgraphs-bt'],
  [
    'visual-check/71-handle-nested-subgraph-cases-rl-link-out-and-link-between-subgraphs.mmd',
    'subgraphs-rl',
  ],
  ['nightly-check/layout-tala-edge-ends.mmd', 'tala-edge-ends'],
  ['nightly-check/layout-tala-branches.mmd', 'tala-branches'],
] as const;

describe('flowchart with layout: tala', () => {
  // The PR tiers, and the fixtures of the nightly tiers that name `layout: tala` themselves.
  const fixtures = [
    ...fixturesOf('flowchart', ['pr-check', 'baseline']),
    ...fixturesOf('flowchart', ['nightly-check', 'visual-check']).filter((file) =>
      /^\s*layout:\s*tala\b/m.test(fixtureText('flowchart', file))
    ),
  ];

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

describe('the shape table', () => {
  // Each `@{ shape }` name, drawn with TALA: the shape the flowchart hands its layout has a row
  // in the adapter's table, so no v13 shape falls back to a rectangle unseen.
  it.each(shapeNames())('maps the shape flowchart draws for %s', async (name) => {
    const { laid, warnings } = await renderWithTala(`flowchart LR\n  A@{ shape: ${name} } --> B\n`);
    expect(warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
    for (const { graph } of laid)
      for (const n of graph.nodes) expect(hasTalaShape(n.shape ?? ''), n.shape).toBe(true);
  });
});

describe("the adapter's graphs as TALA graph JSON", () => {
  it.each(PINNED)('%s is the pinned oracle input, and valid', async (file, name) => {
    const text0 = fixtureText('flowchart', file);
    const render = await renderWithTala(text0);
    const { laid } = render;
    expect(laid).toHaveLength(1);
    const first = laid[0] as (typeof laid)[number];
    // The invariants hold on every Mermaid golden, the drawn edge ends included.
    expect(validateLayout(first.graph, first.model)).toEqual([]);
    expect(await talaEndsOff(text0, render.svg)).toEqual([]);
    const graph = toTala(first.graph).graph;
    const text = `${marshal(graph, 2)}\n`;
    await expect(text).toMatchFileSnapshot(join(INPUTS, `${name}.json`));
    // It is graph JSON: it reads back to the same graph.
    expect(serialize(unmarshal(text))).toStrictEqual(serialize(graph));
  });
});
