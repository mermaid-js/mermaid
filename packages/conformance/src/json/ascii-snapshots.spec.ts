import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../index.ts';

// JSON diagram text output snapshots (#1532, D76, D842): the fruits and person samples and the
// arrays fixture, each in both charsets, through the public `format: 'ascii'` API, with the
// warnings the render gives. The files sit under `__snapshots__/ascii/` (`vitest -u` writes
// them; review the drawing before committing).

const FIXTURES = ['pr-check/fruits', 'pr-check/person-tb', 'baseline/arrays'] as const;

const CHARSETS = ['unicode', 'ascii'] as const;

describe('json text output snapshots (#1532)', () => {
  const m = createMermaid();
  m.initialize({ deterministic: true });
  const cases = FIXTURES.flatMap((f) => CHARSETS.map((charset) => [f, charset] as const));

  it.each(cases)('%s in %s', async (fixture, charset) => {
    const source = readFileSync(join(REPO_ROOT, 'e2e/diagrams/json', `${fixture}.mmd`), 'utf8');
    const out = await m.render('mermaid-0', source, {
      format: 'ascii',
      config: { ascii: { charset } },
    });
    const warnings = out.warnings.map((w) => `${w.code}: ${w.message}`);
    const name = `${fixture.replace(/\//g, '-')}.${charset}.txt`;
    await expect([out.text, '', ...warnings, ''].join('\n')).toMatchFileSnapshot(
      join('__snapshots__', 'ascii', name)
    );
  });
});

it.each([
  ['ascii', 'TB'],
  ['unicode', 'LR'],
] as const)(
  'uses the postLayout graph fields for %s JSON boxes and %s routes',
  async (charset, testDirection) => {
    const src = readFileSync(
      join(REPO_ROOT, 'e2e/diagrams/json/pr-check/person-tb.mmd'),
      'utf8'
    ).replace('direction TB', 'direction ' + testDirection);
    const { createMermaid: createSlim } = await import('mermaid/slim');
    const { json } = await import('@mermaid-js/diagram-json');
    const { ascii } = await import('@mermaid-js/diagram-json/ascii');
    const m = createSlim();
    let placement: ReturnType<typeof json.layout> | undefined;
    await m.registerPlugins([
      {
        ...json,
        layout(...args: Parameters<typeof json.layout>) {
          placement = json.layout(...args);
          return placement;
        },
        ascii,
      },
    ]);
    const options = { format: 'ascii', styled: true, ascii: { charset } } as const;
    const before = await m.render('d', src, options);
    expect(
      before.styledRows
        .flat()
        .some(
          (r) => r.role === 'connector' && (charset === 'unicode' ? /[─│]/u : /[-|]/u).test(r.text)
        )
    ).toBe(true);
    const position = (text: string) => {
      const rows = text.split('\n');
      return (
        rows.find((row) => row.includes('21 2nd Street'))!.indexOf('21 2nd Street') -
        rows.find((row) => row.includes('firstName'))!.indexOf('firstName')
      );
    };
    await m.registerPlugins([
      {
        id: 'shift-address',
        postLayout(laid) {
          if (laid.kind !== 'graph' || laid.units !== 'cell') return laid;
          expect(laid.layout).toBe(placement);
          const { nodes: previous, width, height, groups, direction } = laid.layout;
          const nodes = new Map(previous);
          const address = nodes.get('address')!;
          nodes.set('address', { ...address, x: address.x + 4 });
          // A replacement graph can omit diagram-private measured views.
          return {
            ...laid,
            layout: { nodes, width: width + 4, height, groups, direction, edges: new Map() },
          };
        },
      },
    ]);
    const after = await m.render('d', src, options);
    expect(position(after.text)).toBe(position(before.text) + 4);
    expect(after.styledRows.flat().some((r) => r.role === 'connector')).toBe(false);
    expect(after.warnings.some((w) => w.feature === 'ports')).toBe(false);
    expect(m.renderSync(src, { id: 'd', ...options })).toEqual(after);
  }
);

it('keeps the replacement JSON hook when an earlier preload finishes later', async () => {
  const { createMermaid: createSlim } = await import('mermaid/slim');
  const { json } = await import('@mermaid-js/diagram-json');
  const { default: pkg } = await import('@mermaid-js/diagram-json/package.json');
  const m = createSlim();
  let start!: () => void;
  let finish!: () => void;
  const started = new Promise<void>((resolve) => (start = resolve));
  const pending = new Promise<void>((resolve) => (finish = resolve));
  const initial = {
    manifest: pkg.mermaid,
    detector: json.detector,
    load: async () => ({ json }),
    loadAscii: async () => {
      start();
      await pending;
      return { ascii: () => 'earlier' };
    },
  };
  await m.registerPlugins([initial], { replace: true });
  const earlier = m.preload({ types: ['json'], formats: ['ascii'] });
  await started;
  await m.registerPlugins([{ ...initial, loadAscii: async () => ({ ascii: () => 'latest' }) }], {
    replace: true,
  });
  await m.preload({ types: ['json'], formats: ['ascii'] });
  finish();
  await earlier;
  const src = readFileSync(join(REPO_ROOT, 'e2e/diagrams/json/pr-check/person-tb.mmd'), 'utf8');
  expect(m.renderSync(src, { format: 'ascii' }).text).toBe('latest');
});

it.each(['LR', 'RL'])(
  'reattaches %s row ports when a hook translates the boxes',
  async (direction) => {
    const source = readFileSync(
      join(REPO_ROOT, 'e2e/diagrams/json/pr-check/person-tb.mmd'),
      'utf8'
    ).replace('direction TB', 'direction ' + direction);
    const api = createMermaid();
    const options = { format: 'ascii', styled: true } as const;
    const before = await api.render('rows', source, options);
    await api.registerPlugins([
      {
        id: 'translate-boxes',
        postLayout(laid) {
          if (laid.kind !== 'graph') return laid;
          const nodes = new Map(laid.layout.nodes);
          for (const [id, n] of nodes) nodes.set(id, { ...n, x: n.x + 4 });
          return { ...laid, layout: { ...laid.layout, nodes, width: laid.layout.width + 4 } };
        },
      },
    ]);
    const after = await api.render('rows', source, options);
    expect(after.styledRows).toEqual(before.styledRows);
    expect(after.styledRows.flat().some((run) => run.role === 'connector')).toBe(true);
  }
);
