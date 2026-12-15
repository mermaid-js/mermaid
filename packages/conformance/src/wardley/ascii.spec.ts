import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { WardleyLayout, WardleyModel } from '@mermaid-js/diagram-wardley/testing';
import { labelLines } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('wardley', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as WardleyLayout,
    model = prepared.parse.model as WardleyModel;
  const rows = result.text.split('\n');
  const axis = rows.findIndex((s) => s.startsWith(charset === 'ascii' ? '+-' : '└─'));
  const top = rows.findIndex((s) => s.startsWith(charset === 'ascii' ? '|' : '│'));
  const plot = rows.slice(top, axis);
  const keys = new Map<string, string>();
  for (const [i, n] of model.nodes.entries()) {
    const name = labelLines(layout.nodes[i]!.label.label)[0] ?? '';
    const prefix =
      '  [' + Number(n.y.toPrecision(15)) + ', ' + Number(n.x.toPrecision(15)) + ']  ' + name;
    const keyRow = rows.find((r) => /^\d/.test(r) && r.includes(prefix));
    expect(keyRow).toBeDefined();
    const id = keyRow!.split(' ')[0]!;
    keys.set(n.id, id);
    const plotted = id.split('.')[0]!;
    const band = plot[Math.round((plot.length - 1) * (1 - n.y / 100))]!;
    const marks = [...band.matchAll(/\d+/g)];
    const at = marks.find((m) => m[0] === plotted)?.index;
    expect(at, 'mark ' + plotted + ' in ' + band).toBeDefined();
    expect(Math.abs(at! / rows[axis]!.length - n.x / 100)).toBeLessThan(0.11);
  }
  for (const l of layout.links) {
    if (!keys.has(l.source) || !keys.has(l.target)) continue;
    const mark = l.flow
      ? ({ forward: '+>', backward: '+<', bidirectional: '+<>' } as const)[l.flow]
      : l.dashed
        ? '-.->'
        : '->';
    expect(result.text).toContain(keys.get(l.source) + ' ' + mark + ' ' + keys.get(l.target));
  }
});
it('plots visibility upward and evolution rightward and preserves coincident identities', async () => {
  const r = await createMermaid().render('map', fixture('./fixtures/positions.mmd'), {
    format: 'ascii',
    ascii: { charset: 'ascii', maxWidth: 35 },
    styled: true,
    config: { themeVariables: { wardley: { linkStroke: '#247acf' } } },
  });
  const rows = r.text.split('\n');
  const first = rows.findIndex((s) => s.startsWith('|') && s.includes('1'));
  const second = rows.findIndex((s) => s.startsWith('|') && s.includes('2'));
  expect(first).toBeGreaterThanOrEqual(0);
  expect(second).toBeGreaterThan(first);
  expect(rows[second]!.indexOf('2')).toBeGreaterThan(rows[first]!.indexOf('1'));
  expect(r.text).toContain('2.1  [30, 80]  API');
  expect(r.text).toContain('2.2  [30, 80]  東京');
  expect(r.text).toContain('1 +> 2.1  calls');
  expect(r.text).toContain('Evolve 2.1 -> 3');
  expect(
    r.styledRows
      .flat()
      .some((run) => run.role === 'connector' && run.style?.foreground === '#247acf')
  ).toBe(true);
});
it('names every pipeline member and retains each link kind and its endpoints', async () => {
  const api = createMermaid();
  const pipelines = await api.render(
    'p',
    fixture('../../../../e2e/diagrams/wardley/pr-check/3-should-render-pipelines.mmd'),
    { format: 'ascii' }
  );
  expect(pipelines.text).toContain(
    'Pipeline 1  4 Campfire Kettle, 5 Electric Kettle, 6 Smart Kettle'
  );
  expect(pipelines.text).toContain('3 -> 5');
  const kinds = await api.render(
    'links',
    fixture(
      '../../../../e2e/diagrams/wardley/pr-check/4-should-render-link-types-and-annotations.mmd'
    ),
    { format: 'ascii' }
  );
  expect(kinds.text).toContain('3 +<> 4');
  expect(kinds.text).toContain('4 +< 6');
  expect(kinds.text).toContain('6 +> 5  backup');
});

it('reads the visible pipeline member name and gives annotation text its own color', async () => {
  const source = fixture('./fixtures/pipeline-labels.mmd');
  const api = createMermaid();
  const options = {
    format: 'ascii',
    config: { themeVariables: { wardley: { annotationTextColor: '#247acf' } } },
  } as const;
  const rich = await api.render('pipeline', source, { ...options, styled: true });
  expect(rich.text).toMatch(/Pipeline .+Sub One/);
  expect(rich.styledRows.flat().find((r) => r.text.includes('Capacity'))?.style?.foreground).toBe(
    '#247acf'
  );
  expect(api.renderSync(source, options).warnings.some((w) => w.feature === 'style')).toBe(true);
});

it.each(['ascii', 'unicode'] as const)('pins the kettle example in %s', async (charset) => {
  const input = fixture('../../../../e2e/diagrams/wardley/pr-check/3-should-render-pipelines.mmd');
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/kettle.${charset}.txt`).trimEnd()
  );
});
it.each(['ascii', 'unicode'] as const)(
  'traces the two independent paths through a %s crossing',
  async (charset) => {
    const { text } = await createMermaid().render('cross', fixture('./fixtures/crossing.mmd'), {
      format: 'ascii',
      ascii: { charset },
    });
    const crossing = charset === 'ascii' ? 'x' : '╪',
      h = charset === 'ascii' ? '-' : '─',
      v = charset === 'ascii' ? '|' : '│';
    const lines = text.split('\n'),
      y = lines.findIndex((s) => s.includes(h + crossing + h));
    expect(y).toBeGreaterThan(0);
    const x = lines[y]!.indexOf(crossing);
    expect(lines[y - 1]![x]).toBe(v);
    expect(lines[y + 1]![x]).toBe(v);
    expect(lines[y]).toMatch(/1.*2/);
    expect(lines.slice(0, y).some((s) => s[x] === '3')).toBe(true);
    expect(lines.slice(y + 1).some((s) => s[x] === '4')).toBe(true);
    expect(text).toContain('1 -> 2\n3 -> 4');
  }
);

it('reports dropped emphasis on the authored evolution stages and retains it in styled output', async () => {
  const src = fixture('./fixtures/stage-style.mmd');
  const api = createMermaid();
  const plain = await api.render('stage', src, { format: 'ascii' });
  expect(plain.warnings).toContainEqual(
    expect.objectContaining({ feature: 'emphasis', astIds: ['evolution'] })
  );
  const rich = api.renderSync(src, { format: 'ascii', styled: true });
  expect(rich.warnings).not.toContainEqual(expect.objectContaining({ feature: 'emphasis' }));
  expect(rich.styledRows.flat().find((r) => r.text === 'G')?.style?.bold).toBe(true);
});

it.each(['ascii', 'unicode'] as const)(
  'retains the leftward head next to a two-digit target and omits the self-link in %s',
  async (charset) => {
    const result = await createMermaid().render(
      'head',
      fixture('./fixtures/multi-digit-head.mmd'),
      { format: 'ascii', ascii: { charset } }
    );
    expect(result.text).toContain(charset === 'ascii' ? '10<-' : '10◄─');
    expect(result.text).toContain('11 -> 10');
    expect(result.warnings.some((w) => w.code === 'WARDLEY_LINK_DROPPED')).toBe(true);
    expect(result.text).not.toContain('10 -> 10');
  }
);

it.each(['ascii', 'unicode'] as const)(
  'omits the %s crossing key when a component covers the crossing',
  async (charset) => {
    const { text } = await createMermaid().render(
      'map',
      fixture('./fixtures/covered-crossing.mmd'),
      { format: 'ascii', ascii: { charset } }
    );
    expect(text).toContain('Center');
    expect(text).not.toContain('Crossing (separate links)');
  }
);
