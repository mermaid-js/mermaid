import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { graphemes } from '@mermaid-js/core/ascii';
import {
  parseArchitecture,
  type ArchitectureLayout,
} from '@mermaid-js/diagram-architecture/testing';
import { preprocess } from '@mermaid-js/core/preprocess';
import { REPO_ROOT } from '../corpus.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const fixture = (name: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams/architecture', name + '.mmd'), 'utf8');
const api = createMermaid();
const grouped = fixture('nightly-check/layout-group-edge-beside-junction');

it('uses the same cell geometry for eager and lazy architecture hooks', async () => {
  const { createMermaid: createSlim } = await import('mermaid/slim');
  const { architecture } = await import('@mermaid-js/diagram-architecture');
  const { ascii } = await import('@mermaid-js/diagram-architecture/ascii');
  const eager = createSlim();
  await eager.preload({ formats: ['ascii'], layouts: ['compass'] });
  let placement: ArchitectureLayout | undefined;
  await eager.registerPlugins([
    {
      ...architecture,
      layout(...[model, ctx]: Parameters<typeof architecture.layout>) {
        placement = architecture.layout(model, { ...ctx });
        return placement;
      },
      ascii(...args: Parameters<typeof ascii>) {
        return ascii(...args);
      },
    },
    {
      id: 'check-architecture-layout',
      postLayout(laid, ctx) {
        expect(Object.keys(ctx)).not.toContain('@mermaid-js/core/cell-layout');
        expect(laid.layout).toBe(placement);
        return laid;
      },
    },
  ]);
  const opts = { format: 'ascii' } as const;
  const expected = await api.render('junction', grouped, opts);
  expect(eager.renderSync(grouped, opts)).toEqual(expected);
  expect(await eager.render('junction', grouped, opts)).toEqual(expected);
});

it('reports only an engine that architecture cell layout replaces', async () => {
  const options = { format: 'ascii' } as const;
  const draw = (layout?: string) =>
    api.render(
      'arch',
      layout ? grouped.replace('---', '---\nconfig:\n  layout: ' + layout) : grouped,
      options
    );
  for (const name of [undefined, 'compass']) {
    expect((await draw(name)).warnings.filter((w) => w.feature === 'layout')).toEqual([]);
  }
  for (const name of ['layered', 'elk']) {
    const { warnings } = await draw(name);
    expect(warnings.some((w) => w.code === 'ARCHITECTURE_PLACEMENT_IGNORED')).toBe(false);
    const dropped = warnings.filter((w) => w.feature === 'layout');
    expect(dropped.map((w) => w.code)).toEqual(['ASCII_DROPPED']);
    expect(dropped[0]?.message).toContain('compass');
    expect(dropped[0]?.message).toContain(name);
  }
});

it('reports ignored pixel pins once and keeps the declared cell placement (D784)', async () => {
  const { default: tala } = await import('@mermaid-js/layout-tala');
  const m = createMermaid();
  await m.registerPlugins(tala);
  const options = { format: 'ascii' } as const;
  const before = await m.render('pins', grouped, options);
  const pins =
    'config:\n  tala:\n    pins:\n      s1: { x: 30, y: 20 }\n      s4: { x: 70, y: 50 }';
  const after = await m.render('pins', grouped.replace('---', '---\n' + pins), options);
  expect(after.text).toBe(before.text);
  expect(after.warnings.filter((w) => w.code === 'LAYOUT_PIN_IGNORED')).toHaveLength(1);
});

it.each(['ascii', 'unicode'] as const)(
  'pins the two frame endpoints and the route through j1 in %s',
  async (charset) => {
    const { text } = await api.render('a', grouped, { format: 'ascii', ascii: { charset } });
    await expect(text + '\n').toMatchFileSnapshot(
      './__snapshots__/ascii/group-junction.' + charset + '.txt'
    );
    const rows = text.split('\n'),
      service = rows.findIndex((row) => row.includes('S1'));
    const glyph =
      charset === 'ascii'
        ? { tee: '+', bar: '-', cross: '+', join: '*' }
        : { tee: '├', bar: '─', cross: '┼', join: '●' };
    const lane = rows[service]!;
    expect(lane.slice(lane.indexOf('S1') + 2, lane.indexOf('S4'))).toBe(
      glyph.tee +
        glyph.bar.repeat(5) +
        glyph.cross +
        glyph.bar.repeat(2) +
        '1' +
        glyph.bar.repeat(8) +
        glyph.join +
        glyph.bar.repeat(8) +
        '2' +
        glyph.bar.repeat(2) +
        glyph.cross +
        glyph.bar.repeat(4) +
        (charset === 'ascii' ? '+' : '┤')
    );
    const left = lane.indexOf(glyph.cross, lane.indexOf('S1') + 3);
    const end = lane.lastIndexOf(glyph.cross, lane.indexOf('S4') - 2);
    expect(rows[service + 1]!.slice(left, end + 1)).toBe(
      glyph.tee +
        glyph.bar.repeat(11) +
        '3' +
        glyph.bar.repeat(11) +
        (charset === 'ascii' ? '+' : '┤')
    );
  }
);

it('keeps declared rows and columns and their arrow directions', async () => {
  const { text } = await api.render(
    'a',
    fixture('nightly-check/should-render-a-grid-via-combined-row-column-alignments'),
    { format: 'ascii' }
  );
  const top = text.split('\n').find((row) => row.includes('A1'))!,
    bottom = text.split('\n').find((row) => row.includes('B1'))!;
  for (const n of [1, 2, 3]) {
    const x = top.indexOf('A' + n);
    expect(x).toBeGreaterThan(0);
    expect(bottom.indexOf('B' + n)).toBe(x);
  }
  expect(text.match(/▼/gu)).toHaveLength(3);
  expect(text).toContain('Tier 2');
});

it('keeps Unicode labels at narrow widths and preserves text icons', async () => {
  const { text, warnings } = await api.render('a', fixture('baseline/text/unicode-labels'), {
    format: 'ascii',
    ascii: { charset: 'ascii', maxWidth: 6 },
  });
  for (const title of ['数据库服务器', '中文分组', 'خادم البيانات', '🚀 Launch 🎉', '🔗'])
    expect(text).toContain(title);
  expect(warnings).toContainEqual(expect.objectContaining({ code: 'ASCII_TOO_WIDE' }));
  const icons = await api.render('a', fixture('nightly-check/lexer-text-icons'), {
    format: 'ascii',
  });
  for (const label of ['API', 'Gateway', 'Queue', 'Q', 'Database'])
    expect(icons.text).toContain(label);
});

it('styles authored emphasis on its own runs and reports unsupported underline', async () => {
  const source = fixture('nightly-check/label-markup');
  const plain = await api.render('a', source, { format: 'ascii' });
  const styled = await api.render('a', source, { format: 'ascii', styled: true });
  expect(styled.styledRows.map((r) => r.map((s) => s.text).join('')).join('\n')).toBe(plain.text);
  const runs = styled.styledRows.flat();
  expect(runs.find((r) => r.text === 'bold' && r.role === 'label')?.style).toEqual({ bold: true });
  expect(runs.find((r) => r.text === 'italic' && r.role === 'label')?.style).toEqual({
    italic: true,
  });
  expect(runs.some((r) => r.role === 'connector')).toBe(true);
  expect(runs.some((r) => r.role === 'border')).toBe(true);
  expect(styled.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
    ['service:c'],
  ]);
});

textFixtureProperties('architecture', (source, result, charset, capture) => {
  const { model } = parseArchitecture(source, { preprocessed: preprocess(source) });
  const { architecture } = capture.layout as ArchitectureLayout;
  const parents = new Map([...model.services, ...model.junctions].map((n) => [n.id, n.in]));
  for (const item of [...model.groups, ...model.services, ...model.junctions])
    expect(result.text).toContain(item.id);
  for (const view of [...architecture.nodes, ...architecture.groups, ...architecture.edges]) {
    for (const runs of view.label?.lines ?? [])
      expect(result.text).toContain(
        runs
          .map((r) => r.text)
          .join('')
          .trimEnd()
      );
  }
  for (const [i, e] of model.edges.entries()) {
    const from = e.lhsGroup ? 'group ' + parents.get(e.lhsId) : e.lhsId;
    const to = e.rhsGroup ? 'group ' + parents.get(e.rhsId) : e.rhsId;
    const arrow = (e.lhsInto ? '<' : '') + '--' + (e.rhsInto ? '>' : '');
    expect(result.text).toContain(`[${i + 1}] ${from}.${e.lhsDir} ${arrow} ${to}.${e.rhsDir}`);
  }
  const lines = result.text.split('\n');
  const mark = charset === 'ascii' ? '*' : '●';
  for (const j of model.junctions) {
    const key = lines.find((line) => line.startsWith(mark + ' ' + j.id + ' ('));
    expect(key).toBeDefined();
    const [, xs, ys] = /\((\d+),(\d+)\)$/u.exec(key!)!;
    const cells = graphemes(lines[Number(ys)]!).flatMap((g) => Array<string>(g.width).fill(g.text));
    expect(cells[Number(xs)]).toBe(mark);
  }
});

it('draws the cell positions returned by postLayout (D86, D931)', async () => {
  const m = createMermaid();
  const src = fixture('nightly-check/empty-text-icon');
  const rowOf = (text: string, label: string) =>
    text.split('\n').findIndex((line) => line.includes(label));
  function offset(text: string) {
    return rowOf(text, 'No icon') - rowOf(text, 'Empty');
  }
  const before = await m.render('a', src, { format: 'ascii' });
  await m.registerPlugins([
    {
      id: 'move-service',
      postLayout(laid) {
        if (laid.kind !== 'graph' || laid.units !== 'cell') return laid;
        const nodes = new Map(laid.layout.nodes);
        const service = nodes.get('e')!;
        nodes.set('e', { ...service, y: service.y + 7 });
        const { width, height, groups, edges, direction } = laid.layout;
        return { ...laid, layout: { width, height: height + 7, groups, edges, direction, nodes } };
      },
    },
  ]);
  const after = await m.render('a', src, { format: 'ascii' });
  expect(offset(after.text)).toBe(offset(before.text) + 7);
  expect(m.renderSync(src, { format: 'ascii', id: 'a' })).toEqual(after);
});

it.each(['ascii', 'unicode'] as const)(
  'places a multi-digit RTL route key between its %s endpoints',
  async (charset) => {
    const source = readFileSync(new URL('./fixtures/rtl-markers.mmd', import.meta.url), 'utf8');
    for (const arrow of [true, false]) {
      const data = arrow ? source : source.replace('b9:L <--', 'b9:L --');
      const result = await api.render('rtl', data, {
        format: 'ascii',
        ascii: { charset },
        styled: true,
      });
      const row = result.styledRows.find((r) => r.some((v) => v.text.includes('A9')))!;
      const lane = row.map((run) => run.text).join('');
      const segment = lane.slice(lane.indexOf('A9') + 2, lane.indexOf('B9'));
      const marks = charset === 'ascii' ? ['+', '-', '>', '+'] : ['├', '─', '►', '┤'];
      expect(segment.startsWith(marks[0]! + marks[1]!)).toBe(true);
      expect(segment.endsWith((arrow ? marks[2]! : marks[1]!) + marks[3]!)).toBe(true);
      expect(
        row.some((run) => run.role === 'connector' && run.series === 9 && run.text.includes('10'))
      ).toBe(true);
    }
  }
);

it('keeps moved service ports attached to the route (D86)', async () => {
  const m = createMermaid();
  const src = readFileSync(new URL('./fixtures/rtl-markers.mmd', import.meta.url), 'utf8');
  await m.registerPlugins([
    {
      id: 'move-port',
      postLayout(laid) {
        if (laid.kind !== 'graph') return laid;
        const nodes = new Map(laid.layout.nodes);
        const b = nodes.get('b9')!;
        nodes.set('b9', { ...b, x: b.x + 8 });
        return { ...laid, layout: { ...laid.layout, nodes, width: laid.layout.width + 8 } };
      },
    },
  ]);
  const { text } = await m.render('route', src, { format: 'ascii' });
  expect(text).toMatch(/─►┤B9/);
});
