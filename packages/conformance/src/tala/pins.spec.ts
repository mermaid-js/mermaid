// Mermaid's own code, under the MIT License: see the repository's LICENSE.

/**
 * Pinned nodes with TALA (#1482, D784): flowchart text with `A@{ x, y }` and `tala.pins` goes
 * through the adapter, and the graph it writes is the input of the oracle's Mermaid goldens
 * (`tools/tala-oracle/inputs/mermaid/pins-<case>.json`, laid out in Go as D2's `Layout` does and
 * compared in `mermaid-goldens.spec.ts`). The sources are `pins/*.mmd` and one e2e fixture.
 *
 * Pins that overlap, or that put a node outside its group, behave as TALA does (D784): the
 * plugin's layout is the oracle's, so only the cases that name no such pin hold v13's layout
 * invariants (`validateLayout`).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { validateLayout } from '@mermaid-js/core/layout';
import { toTala } from '@mermaid-js/layout-tala/adapter';
import { marshal, serialize, unmarshal } from './graphjson/index.ts';
import { fixtureText, renderWithTala } from './harness/mermaid-graphs.ts';

const HERE = import.meta.dirname;
const PINS = join(HERE, 'pins');
const INPUTS = join(HERE, '..', '..', '..', '..', 'tools', 'tala-oracle', 'inputs', 'mermaid');

/** The cases: each `pins/*.mmd`, and the e2e fixture that shows a pinned layout. */
const CASES: readonly (readonly [name: string, source: () => string])[] = [
  ...readdirSync(PINS)
    .filter((f) => f.endsWith('.mmd'))
    .sort()
    .map((f) => [f.slice(0, -4), () => readFileSync(join(PINS, f), 'utf8')] as const),
  ['fixture', () => fixtureText('flowchart', 'nightly-check/layout-tala-pins.mmd')],
];

/** Cases whose pins make boxes overlap or leave their group: TALA does what it does. */
const UNRULY = new Set(['overlap', 'outside-group', 'nested-away']);

describe('pinned nodes (D784)', () => {
  it.each(CASES)(
    '%s: pins reach TALA, and the adapter graph is the oracle input',
    async (name, source) => {
      const render = await renderWithTala(source());
      expect(render.warnings.filter((w) => /^(TALA|PIN|LAYOUT)/.test(w.code))).toEqual([]);
      expect(render.laid).toHaveLength(1);
      const { graph, model } = render.laid[0]!;
      const pinned = graph.nodes.filter((n) => n.pin);
      expect(pinned.length).toBeGreaterThan(0);
      if (!UNRULY.has(name)) expect(validateLayout(graph, model)).toEqual([]);
      // The adapter turns each centre into TALA's fixed top-left corner.
      const tala = toTala(graph).graph;
      for (const n of pinned) {
        const t = tala.nodes.find((x) => x.d2Id === n.id)!;
        // The whole numbers the author wrote, not a float one ulp off.
        const x = n.pin!.x - n.width / 2;
        const y = n.pin!.y - n.height / 2;
        expect(
          Number.isInteger(t.fixedTopLeft!.x) && Number.isInteger(t.fixedTopLeft!.y),
          n.id
        ).toBe(true);
        expect(t.fixedTopLeft, n.id).toEqual({ x: Math.round(x), y: Math.round(y) });
      }
      const text = `${marshal(tala, 2)}\n`;
      await expect(text).toMatchFileSnapshot(join(INPUTS, `pins-${name}.json`));
      expect(serialize(unmarshal(text))).toStrictEqual(serialize(tala));
    },
    120_000
  );
});

/** A graph diagram of each type, and the id of a node in it as an author writes it. */
const TYPES: readonly (readonly [type: string, id: string, text: string])[] = [
  ['flowchart', 'A', 'flowchart LR\n  A --> B'],
  ['agentflow', 'a', 'agentflow-beta\n  a --> b'],
  ['class', 'A', 'classDiagram\n  A <|-- B'],
  ['er', 'CUSTOMER', 'erDiagram\n  CUSTOMER ||--o{ ORDER : places'],
  ['state', 'S1', 'stateDiagram-v2\n  [*] --> S1\n  S1 --> S2'],
  [
    'requirement',
    'r1',
    'requirementDiagram\n  requirement r1 {\n    id: 1\n    text: t\n    risk: low\n    verifymethod: test\n  }\n  element e1 {\n    type: sim\n  }\n  e1 - satisfies -> r1',
  ],
  [
    'architecture',
    'a',
    'architecture-beta\n  service a(server)[A]\n  service b(server)[B]\n  a:R -- L:b',
  ],
  [
    'usecase',
    'Inspector',
    'usecase-beta\n  direction LR\n  actor Inspector\n  Inspect("Inspect")\n  Inspector --> Inspect',
  ],
];

const withPins = (text: string, pins: string): string =>
  `---\nconfig:\n  layout: tala\n  tala:\n    pins:\n${pins}\n---\n${text}`;

describe('tala.pins in every graph type (D784)', () => {
  it.each(TYPES)(
    '%s: the node %s is pinned by its id, as the top-left corner',
    async (_type, id, text) => {
      const render = await renderWithTala(withPins(text, `      ${id}: { x: 30, y: -20 }`));
      expect(render.warnings.filter((w) => /^(PIN|LAYOUT)/.test(w.code))).toEqual([]);
      const { graph } = render.laid[0]!;
      const pinned = graph.nodes.filter((n) => n.pin);
      expect(pinned).toHaveLength(1);
      const n = pinned[0]!;
      expect({ x: n.pin!.x - n.width / 2, y: n.pin!.y - n.height / 2 }).toEqual({ x: 30, y: -20 });
    },
    60_000
  );

  it('warns for an id that is no node and for a value that is no pin, and pins neither', async () => {
    const pins = '      Nope: { x: 1, y: 2 }\n      A: { x: 1.5, y: 2 }\n      B: { x: 1 }';
    const render = await renderWithTala(withPins('flowchart LR\n  A --> B', pins));
    expect(render.warnings.filter((w) => w.code.startsWith('PIN')).map((w) => w.code)).toEqual([
      'PIN_UNKNOWN_NODE',
      'PIN_INVALID',
      'PIN_INVALID',
    ]);
    expect(render.laid[0]!.graph.nodes.some((n) => n.pin)).toBe(false);
  });

  it('an inline pin in agentflow wins over the config', async () => {
    const render = await renderWithTala(
      withPins('agentflow-beta\n  a@{ x: 5, y: 6 }\n  a --> b', '      a: { x: 100, y: 100 }')
    );
    const a = render.laid[0]!.graph.nodes.find((n) => n.id === 'a')!;
    expect({ x: a.pin!.x - a.width / 2, y: a.pin!.y - a.height / 2 }).toEqual({ x: 5, y: 6 });
  });

  it('a layout that does not place pins says so once', async () => {
    const mermaid = createMermaid();
    const { warnings } = await mermaid.render('d', 'flowchart LR\n  A@{ x: 1, y: 2 }\n  A --> B');
    expect(warnings.filter((w) => w.code === 'LAYOUT_PIN_IGNORED')).toHaveLength(1);
  });
});

/**
 * A pin inside a group is relative to where the group lands, plus its 60 px padding (D2's
 * `ContainerPadding`), not absolute (D791). With the group at the origin the two readings give
 * the same result (`pins-subgraph`); with another pinned node pushing the group down they do not.
 */
describe('a pin inside a group (D791)', () => {
  const out = JSON.parse(
    readFileSync(join(HERE, 'generated', 'mermaid', 'pins-nested-away.json'), 'utf8')
  ) as { nodes: { d2id: string; topLeft: { x: number; y: number } }[] };
  const at = (id: string) => out.nodes.find((n) => n.d2id === id)!.topLeft;

  it('lands at the group corner plus the padding plus the pin, and the group moved', () => {
    expect(at('g').y).toBeGreaterThan(0);
    expect({ x: at('A').x - at('g').x, y: at('A').y - at('g').y }).toEqual({
      x: 200 + 60,
      y: 100 + 60,
    });
  });

  it('is exact for a pin outside any group', () => {
    expect(at('X')).toEqual({ x: 0, y: 0 });
  });
});
