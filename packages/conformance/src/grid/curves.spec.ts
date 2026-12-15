// `grid.curve`, `grid.edgeCornerRadius` and `grid.lineHops` (D878; spec
// mermaid-js/mermaid-v13#1648, ticket G4 mermaid-js/mermaid-v13#1652), through the public render.
// The engine applies v12's defaults (`rounded`, 5)
// and sets the curve and radius on each model edge, which every graph type draws over its own;
// core's hop step applies `grid.lineHops`' default, `arc`, with D537's precedence.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import gridLayouts from '@mermaid-js/layout-grid';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../index.ts';

const fixture = (name: string): string =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/grid', name), 'utf8');
/** Two routes that cross: top left to bottom right, and bottom left to top right. */
const CROSSING = fixture('nightly-check/19-tl-br-routing-crossing-lines-dont-use-same-path.mmd');
/** Nine edges off diamond, circle and hexagon ports, corner radius 18. */
const RADIUS = fixture('pr-check/26-off-centre-shape-ports-corner-radius.mmd');
const STEP = fixture('nightly-check/25-off-centre-shape-ports-step-curve.mmd');
const BASIS = fixture('nightly-check/33-off-centre-shape-ports-basis-curve.mmd');

/** The fixture's front matter with `lines` added to its config, at the top level or in `grid`. */
const config = (source: string, lines: readonly string[]): string =>
  source.replace(/^config:\n/m, `config:\n${lines.map((l) => `  ${l}\n`).join('')}`);
/** The fixture's `grid` section with `lines` set, replacing any of its own with those keys. */
const grid = (source: string, ...lines: string[]): string => {
  const keys = new Set(lines.map((l) => l.split(':')[0]));
  const rest = source
    .split('\n')
    .filter((l) => !/^ {4}\w+:/.test(l) || !keys.has(l.trim().split(':')[0]))
    .join('\n');
  return rest.replace(/^ {2}grid:\n/m, `  grid:\n${lines.map((l) => `    ${l}\n`).join('')}`);
};
const withoutGrid = (source: string, keys: RegExp): string =>
  source
    .split('\n')
    .filter((l) => !keys.test(l))
    .join('\n');

/** Every edge line's path data, in document order (markers are not lines). */
const lines = (svg: string): string[] =>
  [
    // A line in an edge's group (flowchart, class, state, ER, use case) …
    ...[
      ...svg.matchAll(/<g class="(?:edge|transition|relationship)[^"]*"[^>]*><path d="([^"]+)"/g),
    ],
    // … a line with its classes after its data (mindmap) …
    ...[...svg.matchAll(/<path d="([^"]+)"[^>]* class="edge /g)],
    // … or a line that carries the edge's classes itself (agentflow, requirement, JSON).
    ...[
      ...svg.matchAll(
        /<path class="[^"]*(?:flowchart-link|relationshipLine|mindmap-edge|json-edge)[^"]*"[^>]* d="([^"]+)"/g
      ),
    ],
  ].map((m) => m[1]!);

async function render(source: string) {
  const m = createMermaid();
  m.registerLayoutLoaders(gridLayouts);
  m.initialize({ deterministic: true });
  return m.render('g', source);
}
const paths = async (source: string): Promise<string[]> => lines((await render(source)).svg);

describe('grid.lineHops, the engine override of the shared key (D537, D689)', () => {
  const GAP = /L[\d.]+,[\d.]+M[\d.]+,[\d.]+L/;
  const off = () => paths(config(CROSSING, ['lineHops: false']));

  it('draws arcs at a crossing by default, as v12 did', async () => {
    const plain = await off();
    const dflt = await paths(CROSSING);
    expect(dflt).not.toEqual(plain);
    expect(dflt.join(' ')).not.toMatch(GAP);
    // A hop is an arc between two points of one straight run.
    expect(dflt.join(' ')).toMatch(/[\d.]+,([\d.]+)A[\d.]+,[\d.]+ 0 0,[01] [\d.]+,\1L/);
  });

  it('draws the arc for `arc`, a break for `gap`, and nothing for `false`', async () => {
    const arc = await paths(CROSSING);
    expect(await paths(config(CROSSING, ['grid:', '  lineHops: arc']))).toEqual(arc);
    const gap = await paths(config(CROSSING, ['grid:', '  lineHops: gap']));
    expect(gap.join(' ')).toMatch(GAP);
    expect(gap).not.toEqual(arc);
    const none = await paths(config(CROSSING, ['grid:', '  lineHops: false']));
    expect(none).toEqual(await off());
  });

  it('is turned off by a top-level `lineHops: false` the author set', async () => {
    // Even where the author asked the engine's key for hops: a shared `false` wins everywhere.
    const both = await paths(config(CROSSING, ['lineHops: false', 'grid:', '  lineHops: arc']));
    expect(both).toEqual(await off());
    expect(both).not.toEqual(await paths(CROSSING));
  });

  it('lets the shared key the author set choose the style when `grid.lineHops` is unset', async () => {
    const gap = await paths(config(CROSSING, ['lineHops: gap']));
    expect(gap).toEqual(await paths(config(CROSSING, ['grid:', '  lineHops: gap'])));
    expect(gap).not.toEqual(await paths(CROSSING));
  });

  it('lets `grid.lineHops` the author set win over the shared key', async () => {
    const arc = await paths(config(CROSSING, ['lineHops: gap', 'grid:', '  lineHops: arc']));
    expect(arc).toEqual(await paths(CROSSING));
    const none = await paths(config(CROSSING, ['lineHops: true', 'grid:', '  lineHops: false']));
    expect(none).toEqual(await off());
  });

  it('draws no hops under another layout, where the shared key is off by default', async () => {
    const other = CROSSING.replace('layout: grid', 'layout: layered');
    expect(await paths(other)).toEqual(await paths(config(other, ['lineHops: false'])));
  });
});

describe('grid.curve and grid.edgeCornerRadius, carried on the model', () => {
  it('draws rounded corners of radius 5 by default', async () => {
    const d = (await paths(withoutGrid(RADIUS, /curve:|edgeCornerRadius:/))).join(' ');
    expect(d).toMatch(/A5,5/);
    expect(d).not.toMatch(/A18,18/);
  });

  it('draws the radius `grid.edgeCornerRadius` gives, less where a run is short', async () => {
    const d = (await paths(RADIUS)).join(' ');
    expect(d).toMatch(/A18,18/);
    for (const [, r] of d.matchAll(/A([\d.]+),([\d.]+)/g))
      expect(Number(r)).toBeLessThanOrEqual(18);
  });

  it('draws plain right angles for a radius of 0, and 5 for a value that is not a length', async () => {
    const square = (await paths(grid(RADIUS, 'edgeCornerRadius: 0'))).join(' ');
    expect(square).not.toMatch(/[AC]/);
    const dflt = await paths(withoutGrid(RADIUS, /curve:|edgeCornerRadius:/));
    for (const bad of ['-3', 'wide', '.nan']) {
      const got = await paths(
        grid(withoutGrid(RADIUS, /edgeCornerRadius:/), `edgeCornerRadius: ${bad}`)
      );
      expect(got, bad).toEqual(dflt);
    }
  });

  it('draws right angles for `step`, S-curves for `basis`, and straight legs for `linear`', async () => {
    const step = (await paths(STEP)).join(' ');
    expect(step).not.toMatch(/[AC]/);
    expect((await paths(BASIS)).join(' ')).toMatch(/C/);
    const linear = (await paths(grid(withoutGrid(STEP, /curve:/), 'curve: linear'))).join(' ');
    expect(linear).not.toMatch(/[AC]/);
  });

  it('warns CURVE_UNKNOWN once for an unknown name and draws the default curve', async () => {
    const source = grid(withoutGrid(RADIUS, /curve:/), 'curve: wobbly');
    const r = await render(source);
    expect(r.warnings.filter((w) => w.code === 'CURVE_UNKNOWN')).toHaveLength(1);
    const rounded = await render(RADIUS);
    expect(lines(r.svg)).toEqual(lines(rounded.svg));
  });

  it("beats an edge's own curve and the diagram type's key, as in v12", async () => {
    const own = config(STEP, ['flowchart:', '  curve: basis']).replace(
      '  D --> DT\n',
      '  D --> DT\n  linkStyle 0 interpolate basis\n'
    );
    expect(own).toContain('interpolate basis');
    expect((await paths(own)).join(' ')).not.toMatch(/[AC]/);
  });

  it('draws a self-loop with grid.curve too', async () => {
    const loop = (curve: string) =>
      paths(
        `---\nconfig:\n  layout: grid\n  grid:\n    curve: ${curve}\n---\nflowchart TB\n  A --> A\n`
      );
    expect((await loop('rounded')).join(' ')).toMatch(/A5,5/);
    expect((await loop('step')).join(' ')).not.toMatch(/[AC]/);
  });

  // One edge between two boxes a row and a column apart, so that its route turns.
  const TYPES: Record<string, { body: string; ids: [string, string] }> = {
    flowchart: { body: 'flowchart TB\n  A --> B', ids: ['A', 'B'] },
    agentflow: {
      body: 'agentflow-beta TB\n  a["Start"]\n  b["Review"]\n  a --> b',
      ids: ['a', 'b'],
    },
    class: { body: 'classDiagram\n  A --> B', ids: ['A', 'B'] },
    state: { body: 'stateDiagram-v2\n  A --> B', ids: ['A', 'B'] },
    er: { body: 'erDiagram\n  A ||--o{ B : has', ids: ['A', 'B'] },
    requirement: {
      body: 'requirementDiagram\n  requirement r {\n    id: 1\n  }\n  element e {\n    type: s\n  }\n  e - satisfies -> r',
      ids: ['e', 'r'],
    },
    usecase: { body: 'usecase-beta\n  actor A\n  B("Use")\n  A --> B', ids: ['A', 'B'] },
    mindmap: { body: 'mindmap\n  A\n    B', ids: ['A', 'B'] },
  };
  const typed = (name: string, ...section: string[]): string => {
    const { body, ids } = TYPES[name]!;
    return [
      '---',
      'config:',
      '  layout: grid',
      '  grid:',
      ...section.map((l) => `    ${l}`),
      '    placements:',
      `      ${ids[0]}: { row: 1, column: 1 }`,
      `      ${ids[1]}: { row: 2, column: 2 }`,
      '---',
      body,
    ].join('\n');
  };
  for (const name of Object.keys(TYPES)) {
    it(`draws a ${name} edge with grid.curve and grid.edgeCornerRadius`, async () => {
      const rounded = (await paths(typed(name, 'edgeCornerRadius: 3'))).join(' ');
      expect(rounded, name).toMatch(/A3,3/);
      const step = await render(typed(name, 'curve: step'));
      expect(step.svg, name).not.toMatch(/NaN|Infinity/);
      const d = lines(step.svg).join(' ');
      expect(d, name).not.toBe('');
      expect(d, name).not.toMatch(/[ACQ]/);
      expect(
        step.warnings.map((w) => w.code),
        name
      ).not.toContain('CURVE_UNKNOWN');
    });
  }

  // JSON draws `step` of its own, so a `rounded` corner shows that it draws the model's curve. Hops
  // are off, so that every arc is a corner.
  it('draws a JSON edge with grid.curve, over its own step', async () => {
    const json = (curve: string) =>
      paths(
        `---\nconfig:\n  layout: grid\n  grid:\n    lineHops: false\n    curve: ${curve}\n---\njson\n{"a": {"b": 1, "c": [1, 2]}, "d": {"e": 3}}\n`
      );
    const rounded = (await json('rounded')).join(' ');
    expect(rounded).not.toBe('');
    expect(rounded).toMatch(/A5,5/);
    expect((await json('linear')).join(' ')).not.toMatch(/[ACQ]/);
  });

  it('leaves the curves of another layout alone', async () => {
    const layered = STEP.replace('layout: grid', 'layout: layered');
    expect((await paths(layered)).join(' ')).toMatch(/[AC]/);
  });

  it('gives no NaN for a radius far over every run', async () => {
    for (const source of [RADIUS, CROSSING]) {
      const r = await render(
        grid(source.includes('grid:') ? source : config(source, ['grid:']), 'edgeCornerRadius: 400')
      );
      expect(r.svg).not.toMatch(/NaN|Infinity/);
    }
  });

  it('leaves room past the arrowhead for full default corner arcs on outer-lane routes (#9035)', async () => {
    const outer = fixture('pr-check/12-edges-from-outer-node-to-nodes-in-group-below.mmd');
    const circle = outer.replace('C --> E', 'C --o E');
    for (const source of [outer, circle, config(CROSSING, ['lineHops: false'])]) {
      const d = (await paths(source)).join(' ');
      const radii = [...d.matchAll(/A([\d.]+),([\d.]+)/g)].map((m) => Number(m[1]));
      expect(radii.length).toBeGreaterThan(0);
      for (const r of radii) expect(r).toBe(5);
    }
  });
});
