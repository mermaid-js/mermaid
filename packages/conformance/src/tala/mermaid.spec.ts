// Mermaid's own code, under the MIT License: see the repository's LICENSE.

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

/** Each edge end of `svg` at a node, with how far it is off the outline the node draws. */
function endDistances(svg: string, gap: number): Map<string, { node: string; off: number }> {
  const drawn = drawnOf(svg);
  const out = new Map<string, { node: string; off: number }>();
  for (const [index, e] of drawn.edges.entries()) {
    for (const atSource of [true, false]) {
      const off = endOffOutline(drawn, e, gap, atSource);
      if (off === undefined) continue;
      const node = atSource ? e.from : e.to;
      out.set(`${index} ${e.from}>${e.to}@${atSource ? 'source' : 'target'}`, { node, off });
    }
  }
  return out;
}

/**
 * The ends `layout: tala` leaves more than 1 px off the drawn outline, with the distance under
 * both layouts. Nothing is dropped here: the spec lists each known exception by fixture.
 */
async function talaEndsOff(text: string, talaSvg: string): Promise<string[]> {
  const gap = await arrowheadGapOf(text);
  const mermaid = createMermaid();
  mermaid.initialize({ deterministic: true });
  const layered = endDistances((await mermaid.render('d', text)).svg, gap);
  const out: string[] = [];
  for (const [end, { off }] of endDistances(talaSvg, gap)) {
    if (off <= 1) continue;
    const under = layered.get(end)?.off;
    out.push(
      `${end}: ${off.toFixed(1)} px (layered ${under === undefined ? '-' : under.toFixed(1)})`
    );
  }
  return out;
}

/**
 * The fixtures of the Mermaid goldens (#1480, D785) and the name of each one's input. The adapter
 * writes each input to `tools/tala-oracle/inputs/mermaid/<name>.json`; the oracle lays it out as
 * D2's `Layout` does and writes `generated/mermaid/<name>.json`, which `mermaid-goldens.spec.ts`
 * compares with the plugin. Chosen for: subgraphs (nested, with their own direction, BT, RL),
 * nodes TALA grows and self-loops, every classic shape, the two PR-tier fixtures where the route
 * refinements change a route, and the branch order.
 */
/**
 * The fixtures with ends the outline reader finds more than 1 px off under `layered` too, and
 * why. In them every end TALA leaves off is off by the same under `layered` (within 0.5 px): the
 * end is drawn the same way, and the reader, not the layout, cannot place it.
 */
const OFF_OUTLINE: Readonly<Record<string, string>> = {
  'baseline/edges/arrow-circle.mmd': 'a circle head: measured from its centre, the line end',
  'baseline/edges/arrow-cross.mmd': 'a cross head: measured from its centre, the line end',
  'baseline/edges/double-arrow-circle.mmd': 'circle heads, as above',
  'baseline/edges/double-arrow-cross.mmd': 'cross heads, as above',
  'baseline/edges/curves.mmd': 'circle and cross heads, as above',
  'baseline/embedded/class-untitled.mmd': "an embedded class diagram's frame, not a shape outline",
  'baseline/icons/default.mmd': 'an icon shape: its frame is not read',
  'baseline/icons/neo-dark.mmd': 'an icon shape, as above',
  'baseline/icons/neo.mmd': 'an icon shape, as above',
  'baseline/icons/redux.mmd': 'an icon shape, as above',
  'pr-check/5-icon-shape-bundled.mmd': 'an icon shape, as above',
  'baseline/shapes/bracket-ellipse.mmd': 'an `<ellipse>`, which the reader does not read',
  'baseline/shapes/bang.mmd': "bang's ends stop on the hull of its spikes, by design",
};

/** The ends of `off` (from {@link talaEndsOff}) that `layered` does not miss by the same. */
const worseThanLayered = (off: readonly string[]): string[] =>
  off.filter((line) => {
    const m = /: (\S+) px \(layered (\S+)\)$/.exec(line);
    const [tala, layered] = [Number(m?.[1]), Number(m?.[2])];
    if (Number.isNaN(tala) && Number.isNaN(layered)) return false;
    return !(tala === layered || Math.abs(tala - layered) <= 0.5);
  });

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
      if (render.laid.length > 0) {
        const off = await talaEndsOff(text, render.svg);
        // A fixture that is not listed has every end on the outline; a listed one, none worse
        // than under `layered`.
        expect(file in OFF_OUTLINE ? worseThanLayered(off) : off).toEqual([]);
        // A listed fixture still needs its entry.
        if (file in OFF_OUTLINE) expect(off.length, OFF_OUTLINE[file]).toBeGreaterThan(0);
      }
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

describe('the shape table', () => {
  // Each `@{ shape }` name, drawn with TALA: the shape the flowchart hands its layout has a row
  // in the adapter's table, so no v13 shape falls back to a rectangle unseen; and every edge end
  // at it, from every side and on a node TALA grew, lies on the outline it draws.
  it.each(shapeNames())(
    'maps %s, and ends every edge on its drawn outline',
    async (name) => {
      for (const hub of HUBS) {
        for (const dir of ['TD', 'LR', 'BT', 'RL']) {
          const text = hub(name, dir);
          const { laid, warnings, svg } = await renderWithTala(text);
          expect(warnings.filter((w) => w.code.startsWith('TALA'))).toEqual([]);
          for (const { graph } of laid)
            for (const n of graph.nodes) expect(hasTalaShape(n.shape ?? ''), n.shape).toBe(true);
          const shape = laid[0]?.graph.nodes.find((n) => n.id === 'A')?.shape ?? '';
          const allowed = KNOWN[shape]?.px ?? 1;
          const off = (await endsAtA(text, svg)).filter((e) => e.off > allowed);
          expect(off, `${dir}: ${text}`).toEqual([]);
        }
      }
    },
    60_000
  );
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

// Go's `hasPlainTextLoop` (D785): a lone text label with one self-loop gets its measured size as
// its desired size. Go also asks for plain one-line text and an unstyled edge; the `LayoutGraph`
// carries neither text nor styles, so the port cannot tell, and gives these the desired size
// where D2 would not. These pin that, so a change to it is seen.
describe('a lone text node with a self-loop', () => {
  const desired = async (text: string): Promise<[unknown, unknown]> => {
    const { laid } = await renderWithTala(text);
    const n = toTala((laid[0] as (typeof laid)[number]).graph).graph.nodes[0];
    return [n?.desiredWidth, n?.desiredHeight];
  };
  const set = (pair: [unknown, unknown]): boolean => pair.every((v) => typeof v === 'number');

  it('gets its measured size, as in D2', async () => {
    expect(
      set(await desired('flowchart LR\n  A@{ shape: text, label: "plain" }\n  A --> A\n'))
    ).toBe(true);
  });

  it.each([
    ['multi-line text', 'flowchart LR\n  A@{ shape: text, label: "two<br/>lines" }\n  A --> A\n'],
    ['a thick loop', 'flowchart LR\n  A@{ shape: text, label: "plain" }\n  A ==> A\n'],
    ['a dotted loop', 'flowchart LR\n  A@{ shape: text, label: "plain" }\n  A -.-> A\n'],
  ])('gets it with %s too, where D2 would not (the port cannot tell)', async (_case, text) => {
    expect(set(await desired(text))).toBe(true);
  });

  it('does not with a label on the loop, or with heads at both ends', async () => {
    for (const text of [
      'flowchart LR\n  A@{ shape: text, label: "plain" }\n  A -- x --> A\n',
      'flowchart LR\n  A@{ shape: text, label: "plain" }\n  A <--> A\n',
    ])
      expect(set(await desired(text))).toBe(false);
  });
});
