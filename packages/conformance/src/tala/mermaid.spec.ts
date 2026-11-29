/**
 * Mermaid cases for the TALA port (#1466, #1479): flowchart fixtures drawn with `layout: tala`,
 * which since #1479 is TALA's own layout.
 *
 * - Every flowchart fixture of the PR tiers is laid out by TALA and passes v13's layout
 *   invariants (`validateLayout`): no node overlap, groups around their members, edge ends on
 *   their boxes, labels clear of nodes and inside the drawing.
 * - The adapter's in pass, written as TALA's graph JSON, is the input the Go oracle reads to
 *   make Mermaid goldens (#1480). `mermaid/generated/*.input.json` pins it for three fixtures; see
 *   README.md for how those files were checked with the oracle.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import { toTala } from '@mermaid-js/layout-tala/adapter';
import { marshal, serialize, unmarshal } from './graphjson/index.ts';
import { fixturesOf, fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';
import type { TalaRender } from './harness/mermaid-graphs.ts';

const MERMAID = join(import.meta.dirname, 'mermaid', 'generated');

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
      const render = await renderWithTala(fixtureText('flowchart', file));
      renders.set(file, render);
      expect(render.warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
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
