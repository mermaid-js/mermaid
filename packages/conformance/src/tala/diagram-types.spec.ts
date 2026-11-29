/**
 * The other graph diagram types with `layout: tala` (#1483, D789): class, state, ER,
 * requirement, usecase, agentflow, and mindmap and architecture, which choose TALA only when
 * named. Every fixture of the PR tiers is laid out by TALA through the public seam and
 * passes v13's layout invariants (`validateLayout`), and each edge end reaches the outline its
 * node is drawn with, as far as `layered` brings it: the SVG's ends are read for every type
 * (`drawn-ends.ts`) and no end is further from the nearest outline than the same end under
 * `layered`, within `TOLERANCE`. `mermaid-goldens.spec.ts` checks the pinned inputs below
 * against the oracle.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateLayout } from '@mermaid-js/core/layout';
import { toTala } from '@mermaid-js/layout-tala/adapter';
import { createMermaid } from 'mermaid';
import { endDistances } from './drawn-ends.ts';
import { marshal, serialize, unmarshal } from './graphjson/index.ts';
import { fixturesOf, fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';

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

/** How much further from an outline than under `layered` an end may be (arrowhead rounding). */
const TOLERANCE = 2;
const TIMEOUT = 180_000;

/** The folders of `e2e/diagrams/` that hold a graph diagram type's fixtures. */
const TYPES = [
  'class-diagram',
  'state-diagram',
  'state-diagram-v2',
  'er-diagram',
  'requirement',
  'usecase',
  'agentflow',
  'mindmap',
  'architecture',
] as const;

/**
 * Fixtures whose ends the reader cannot judge, with why. Every other fixture has no end further
 * from an outline than `layered`'s. Hand-drawn fixtures are left out in the test: their outlines
 * are curves the reader does not read.
 */
const UNREAD: Readonly<Record<string, string>> = {
  'class-diagram/baseline/relationships/two-way-and-lollipop.mmd':
    'a lollipop interface draws no outline: its end is a circle the line carries',
  'architecture/pr-check/should-render-an-architecture-diagram-with-group-edges.mmd':
    "`{group}` ends: the line meets the group's cloud, a curve the reader does not read",
};

/**
 * Whether the reader can judge a fixture's ends. A use case diagram's actor is a glyph with its
 * name under it: the reader measures to the glyph, so an end on the side of the actor's box
 * under the name reads 40 to 60 px away, and one on its other sides 23 to 25 px, under
 * `layered` too. `actor-ends.spec.ts` of the usecase package checks the ends at a grown actor.
 */
const readable = (type: string, text: string): boolean =>
  !(type === 'usecase' && /^\s*actor\b/m.test(text)) && !/\blook:\s*handDrawn\b/.test(text);

describe.each(TYPES)('%s with layout: tala', (type) => {
  const fixtures = fixturesOf(type, ['pr-check', 'baseline']);

  it('has fixtures to check', () => {
    expect(fixtures.length).toBeGreaterThan(5);
  });

  it.each(fixtures)(
    '%s: valid layout, edge ends at the drawn outlines',
    async (file) => {
      const text = fixtureText(type, file);
      const render = await renderWithTala(text);
      expect(render.warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
      for (const { graph, model } of render.laid) expect(validateLayout(graph, model)).toEqual([]);
      if (render.laid.length === 0 || !readable(type, text) || `${type}/${file}` in UNREAD) return;
      const mermaid = createMermaid();
      mermaid.initialize({ deterministic: true });
      const layered = endDistances((await mermaid.render('d', text)).svg);
      const worse: string[] = [];
      for (const [end, off] of endDistances(render.svg)) {
        const was = layered.get(end);
        if (was === undefined || off > was + TOLERANCE) {
          worse.push(`${end}: ${off.toFixed(1)} px (layered ${was?.toFixed(1) ?? '-'})`);
        }
      }
      expect(worse).toEqual([]);
    },
    TIMEOUT
  );
});

/**
 * The fixtures of the Mermaid goldens of the other types (#1483, D789) and the name of each one's
 * input, in `tools/tala-oracle/inputs/mermaid/<name>.json`, laid out by the oracle as D2's `Layout`
 * does (`mermaid-goldens.spec.ts`). `class-all-types` has `<|--` edges, which TALA lays out turned
 * round: the first golden with `reversedForLayout`. The others hold a self-loop with end labels,
 * composites, a node TALA grows, a `{group}` edge, a flow's frame.
 */
const PINNED = [
  ['class-diagram', 'baseline/relationships/all-types.mmd', 'class-all-types'],
  ['class-diagram', 'baseline/relationships/two-self-loops.mmd', 'class-two-self-loops'],
  ['state-diagram-v2', 'baseline/composites/nested.mmd', 'state-nested'],
  ['state-diagram-v2', 'baseline/states/choice.mmd', 'state-choice'],
  ['er-diagram', 'baseline/edge-labels/tags.mmd', 'er-tags'],
  ['requirement', 'baseline/relations/all-kinds-lr.mmd', 'requirement-all-kinds'],
  ['usecase', 'pr-check/small-representative-visual-snapshot.mmd', 'usecase-representative'],
  ['agentflow', 'baseline/layout/nested-collapsed-flows.mmd', 'agentflow-nested-flows'],
  ['mindmap', 'baseline/themes/default.mmd', 'mindmap-themes'],
  [
    'architecture',
    'pr-check/should-render-an-architecture-diagram-with-group-edges.mmd',
    'architecture-group-edges',
  ],
] as const;

describe("the adapter's graphs of the other types as TALA graph JSON", () => {
  it.each(PINNED)('%s %s is the pinned oracle input, and valid', async (type, file, name) => {
    const { laid } = await renderWithTala(fixtureText(type, file));
    expect(laid).toHaveLength(1);
    const first = laid[0] as (typeof laid)[number];
    expect(validateLayout(first.graph, first.model)).toEqual([]);
    const graph = toTala(first.graph).graph;
    const text = `${marshal(graph, 2)}\n`;
    await expect(text).toMatchFileSnapshot(join(INPUTS, `${name}.json`));
    expect(serialize(unmarshal(text))).toStrictEqual(serialize(graph));
  });

  it('has an edge laid out turned round (class `<|--`)', () => {
    const text = readFileSync(join(INPUTS, 'class-all-types.json'), 'utf8');
    expect(text).toContain('"reversedForLayout": true');
  });
});
