// Mermaid's own code, under the MIT License: see the repository's LICENSE.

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
import type { LayoutGraph } from '@mermaid-js/core/layout';
import { toTala } from '@mermaid-js/layout-tala/adapter';
import { createMermaid } from 'mermaid';
import { endDistances } from './drawn-ends.ts';
import type { Pt } from '../flowchart-drawn.ts';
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

/** How much further from an outline than under `layered` an end may be. */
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
 * What the reader adds for a use case diagram: an actor is a glyph with its name under it, and
 * its edges end on the box it was measured at (D789), so that box is its outline. The boxes are
 * the graph's measured sizes, about where each actor's `<g>` sits.
 */
function actorBoxes(graph: LayoutGraph): (centres: ReadonlyMap<string, Pt>) => Pt[][] {
  return (centres) =>
    graph.nodes
      .filter((n) => n.shape === 'actor')
      .flatMap((n) => {
        const at = centres.get(n.id.replace(/^actor:/, ''));
        if (!at) return [];
        const [hw, hh] = [n.width / 2, n.height / 2];
        return [
          [
            [at[0] - hw, at[1] - hh],
            [at[0] + hw, at[1] - hh],
            [at[0] + hw, at[1] + hh],
            [at[0] - hw, at[1] + hh],
          ] as Pt[],
        ];
      });
}

/** The ends of `svg` further from an outline than the same end of `layered`'s. */
function worseThanLayered(talaSvg: string, layeredSvg: string, graph: LayoutGraph): string[] {
  const extra = actorBoxes(graph);
  const layered = endDistances(layeredSvg, extra);
  const worse: string[] = [];
  for (const [end, off] of endDistances(talaSvg, extra)) {
    const was = layered.get(end);
    if (was === undefined || off > was + TOLERANCE) {
      worse.push(`${end}: ${off.toFixed(1)} px (layered ${was?.toFixed(1) ?? '-'})`);
    }
  }
  return worse;
}

/** The ends of a fixture's TALA drawing that are further from an outline than `layered`'s. */
async function endsWorseThanLayered(type: string, file: string): Promise<string[]> {
  const text = fixtureText(type, file);
  const render = await renderWithTala(text, engineOptionsFor(type, file));
  const first = render.laid[0];
  // A fixture that names another layout itself has no TALA drawing to check.
  if (!first) return [];
  const mermaid = createMermaid();
  mermaid.initialize({ deterministic: true });
  return worseThanLayered(render.svg, (await mermaid.render('d', text)).svg, first.graph);
}

const LOLLIPOP = 'class-diagram/baseline/relationships/two-way-and-lollipop.mmd';
const GROUP_EDGES =
  'architecture/pr-check/should-render-an-architecture-diagram-with-group-edges.mmd';
// Nine composite states beside a 14×14 `[*]` start circle (cellSize = 21, n = 10 so Go TALA
// omits checkedPositionsCache): LocalOptimize spends ~1.21B units (~14 s), so a default render
// intentionally falls back to `layered` with `TALA_WORK_LIMIT` (D851). Conformance lifts the
// budget to check TALA's own layout invariants and edge ends, and asserts the default fallback
// separately below.
const OVER_RENDER_BUDGET =
  'state-diagram-v2/pr-check/should-render-edge-labels-correctly-with-multiple-transitions.mmd';

function engineOptionsFor(type: string, file: string): { workBudget: number } | undefined {
  return `${type}/${file}` === OVER_RENDER_BUDGET ? { workBudget: Infinity } : undefined;
}

describe.each(TYPES)('%s with layout: tala', (type) => {
  const fixtures = fixturesOf(type, ['pr-check', 'baseline']);

  it('has fixtures to check', () => {
    expect(fixtures.length).toBeGreaterThan(5);
  });

  it.each(fixtures)(
    '%s: valid layout',
    async (file) => {
      const render = await renderWithTala(fixtureText(type, file), engineOptionsFor(type, file));
      expect(render.warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
      for (const { graph, model } of render.laid) expect(validateLayout(graph, model)).toEqual([]);
    },
    TIMEOUT
  );

  // Every fixture but the two skipped below, which have a test of their own.
  it.each(fixtures.filter((file) => ![LOLLIPOP, GROUP_EDGES].includes(`${type}/${file}`)))(
    '%s: edge ends at the drawn outlines',
    async (file) => {
      expect(await endsWorseThanLayered(type, file)).toEqual([]);
    },
    TIMEOUT
  );
});

it(
  'falls back to layered with TALA_WORK_LIMIT on the 1.2B-unit composite-state outlier at the default budget (D851)',
  async () => {
    const [type, ...rest] = OVER_RENDER_BUDGET.split('/');
    const render = await renderWithTala(fixtureText(type!, rest.join('/')));
    expect(render.warnings.map((w) => w.code)).toEqual(['TALA_WORK_LIMIT']);
    for (const { graph, model } of render.laid) expect(validateLayout(graph, model)).toEqual([]);
  },
  TIMEOUT
);

// Skipped, and listed in `allowlists/skips.json`: a skipped test holds the real check, so that
// removing the entry and the `.skip` runs it.
it.skip(
  'class-diagram lollipop: a lollipop interface draws no outline for its end to meet',
  async () => {
    expect(
      await endsWorseThanLayered('class-diagram', LOLLIPOP.split('/').slice(1).join('/'))
    ).toEqual([]);
  },
  TIMEOUT
);

it.skip(
  'architecture group edges: a {group} end meets the service, not the group (D789)',
  async () => {
    expect(
      await endsWorseThanLayered('architecture', GROUP_EDGES.split('/').slice(1).join('/'))
    ).toEqual([]);
  },
  TIMEOUT
);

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
