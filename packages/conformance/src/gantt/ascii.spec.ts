import type { GanttLayout } from '@mermaid-js/diagram-gantt/testing';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { parseSvg } from '../svg-tree.ts';
import { checkSchedule } from '../ascii/time-chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const now = new Date(2025, 5, 2).getTime();
const source = readFileSync(new URL('./fixtures/text-overlap.mmd', import.meta.url), 'utf8');

it('places overlapping tasks and coincident milestone, vertical marker and today on one dated axis', async () => {
  const { text } = await createMermaid().render('chart', source, { format: 'ascii', now });
  const rows = text.split('\n');
  const at = (name: string) => rows.find((r) => r.startsWith(name))!;
  const june2 = rows.find((r) => r.includes('01') && r.includes('02'))!.indexOf('02');
  expect(at('Build')[june2]).toBe('█');
  expect(at('Test')[june2]).toBe('█');
  expect(at('Today')[june2]).toBe('│');
  expect(at('Ship').indexOf('◆')).toBe(at('Gate').indexOf('│'));
  expect(at('Ship').indexOf('◆')).toBeGreaterThan(june2);
});

textFixtureProperties('gantt', (_source, result, charset, captured) => {
  checkSchedule(result.text, captured.layout as GanttLayout, charset);
});

it.each([
  'pr-check/multiple-dependencies-syntax.mmd',
  'baseline/features/compact.mmd',
  'baseline/features/top-axis.mmd',
  'baseline/text/title-and-accessibility.mmd',
])('labels each axis tick once, at an even pitch, in %s (#9360)', async (name) => {
  const fixture = readFileSync(
    new URL(`../../../../e2e/diagrams/gantt/${name}`, import.meta.url),
    'utf8'
  );
  const { text } = await createMermaid().render('chart', fixture, { format: 'ascii', now });
  const rows = text.split('\n');
  const axis = rows.findIndex((row) => row.includes('┴'));
  const tees = [...rows[axis]!.matchAll(/┴/g)].map((match) => match.index);
  const labels = tees.map((x) => rows[axis - 1]!.slice(x).trim().split(/\s+/)[0]);
  expect(new Set(labels).size).toBe(labels.length);
  const gaps = tees.slice(1).map((x, i) => x - tees[i]!);
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1);
  if (name.includes('multiple-dependencies')) {
    expect(labels).toEqual(
      ['20', '21', '22', '23', '24', '25', '26', '27', '28'].map((d) => `${d}/07`)
    );
  }
  const gate = rows.find((row) => row.startsWith('Gate'));
  if (gate) expect(rows[axis - 1]!.indexOf('2024-01-04')).toBe(gate.indexOf('│'));
});

it.each([
  [
    'the 5-years interval fixture',
    readFileSync(
      new URL(
        '../../../../e2e/diagrams/gantt/pr-check/should-render-a-gantt-diagram-with-very-large-intervals-skipping-excludes-if-interval-5-years.mmd',
        import.meta.url
      ),
      'utf8'
    ),
  ],
  [
    'monthly ticks under %d',
    'gantt\n  dateFormat YYYY-MM-DD\n  axisFormat %d\n  Long : 2024-01-01, 2025-01-01',
  ],
])('keeps a repeated axis label that is on another date, in %s (#9360)', async (_, fixture) => {
  const { text } = await createMermaid().render('chart', fixture, { format: 'ascii', now });
  const axis = text.split('\n').find((row) => row.includes('┴'))!;
  expect(axis.split('┴').length - 1).toBeGreaterThan(1);
});

it.each(['ascii', 'unicode'] as const)(
  'pins sectioned milestones and vertical markers in %s',
  async (charset) => {
    const fixture = readFileSync(
      new URL(
        '../../../../e2e/diagrams/gantt/baseline/features/milestones-and-vert.mmd',
        import.meta.url
      ),
      'utf8'
    );
    const result = await createMermaid().render('chart', fixture, {
      format: 'ascii',
      now: new Date(2024, 0, 5).getTime(),
      ascii: { charset },
    });
    expect(result.text + '\n').toBe(
      readFileSync(
        new URL(`./fixtures/milestones-and-vert.${charset}.txt`, import.meta.url),
        'utf8'
      )
    );
  }
);

it('preserves narrow-width labels, reports a dropped click, and reconstructs styled bars', async () => {
  const m = createMermaid();
  const narrow = readFileSync(new URL('./fixtures/text-narrow.mmd', import.meta.url), 'utf8');
  const result = await m.render('chart', narrow, {
    format: 'ascii',
    styled: true,
    now,
    ascii: { maxWidth: 4 },
  });
  expect(result.text).toContain('部品👩‍🔬');
  expect(result.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
  expect(result.warnings.map((w) => w.feature)).toContain('link');
  expect(result.styledRows.flat().some((run) => run.role === 'series' && run.series === 0)).toBe(
    true
  );
  expect(result.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toEqual(
    result.text
  );
});

it('reports the title and task occurrences whose markup cannot be printed', async () => {
  const markup = source
    .replace('gantt', 'gantt\n  title <b>Schedule</b>')
    .replace('Build', '<u>Build</u>');
  const m = createMermaid();
  const styled = await m.render('chart', markup, { format: 'ascii', now, styled: true });
  expect(styled.warnings.find((w) => w.feature === 'emphasis')?.astIds).toEqual(['t:b']);
  const plain = await m.render('chart', markup, { format: 'ascii', now });
  expect(plain.warnings.find((w) => w.feature === 'emphasis')?.astIds).toEqual(['st:2', 't:b']);
});

it('reports a todayMarker style that the text output cannot draw', async () => {
  const marked = (style: string) =>
    source.replace('tickInterval 1day', `tickInterval 1day\n  todayMarker ${style}`);
  const m = createMermaid();
  const lost = async (style: string, styled: boolean) => {
    const r = await m.render('chart', marked(style), { format: 'ascii', now, styled });
    return r.warnings.find((w) => w.feature === 'style')?.astIds ?? [];
  };
  expect(await lost('stroke:#0000FF', true)).toEqual([]);
  expect(await lost('stroke:#0000FF', false)).toEqual(['st:5']);
  expect(await lost('stroke-width:5px,stroke:#0000FF', true)).toEqual(['st:5']);
});

it('assigns the resolved status colours and derived base theme to the scheduled bars', async () => {
  const fixture = readFileSync(
    new URL('../../../../e2e/diagrams/gantt/baseline/config/theme-variables.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const r = await m.render('chart', fixture, { format: 'ascii', now, styled: true });
  const bars = r.styledRows
    .map((row) => row.filter((v) => v.role === 'series' && v.text.includes('█')))
    .filter((marks) => marks.length);
  expect(bars.map((bar) => [...new Set(bar.map((v) => v.style?.foreground))])).toEqual([
    ['#1d3557'],
    ['#e63946'],
    ['#457b9d'],
  ]);
  const plain = await m.render('chart', fixture, { format: 'ascii', now });
  expect(plain.warnings.some((w) => w.feature === 'style')).toBe(true);
});

it('retains the available status colour when another author colour needs a CSS context', async () => {
  const m = createMermaid();
  m.initialize({ themeVariables: { doneTaskBkgColor: '#112233', critBkgColor: 'currentColor' } });
  const result = await m.render('chart', source, { format: 'ascii', now, styled: true });
  expect(result.warnings.filter((w) => w.feature === 'style')).toHaveLength(1);
  expect(
    result.styledRows
      .flat()
      .some((run) => run.role === 'series' && run.style?.foreground === '#112233')
  ).toBe(true);
});

it('renders structured headings for sections containing only vertical markers', async () => {
  const fixture = source.replace('  Gate', '  section <u>Events</u><br><b>Markers</b>\n  Gate');
  const result = await createMermaid().render('chart', fixture, {
    format: 'ascii',
    now,
    styled: true,
  });
  expect(result.text).toContain('Events\nMarkers\nGate');
  expect(result.styledRows.flat().find((r) => r.text === 'Markers')?.style?.bold).toBe(true);
  expect(result.warnings.find((w) => w.feature === 'emphasis')?.astIds).toEqual([
    expect.stringMatching(/^s:.*Events.*Markers/u),
  ]);
});

it('applies the text cell budget after scheduling a small chart', async () => {
  const m = createMermaid();
  m.initialize({ limits: { maxLayoutWork: 400 } });
  const render = m.render('chart', source, { format: 'ascii', now });
  await expect(render).rejects.toMatchObject({ code: 'LIMIT', limit: 'maxLayoutWork' });
  await expect(render).rejects.toThrow('Text rendering');
});

it('uses the SVG section slot for each occurrence of a repeated section', async () => {
  const input = readFileSync(new URL('./fixtures/repeated-section.mmd', import.meta.url), 'utf8');
  const api = createMermaid();
  const { svg } = await api.render('slots', input, { now });
  const tree = parseSvg(svg);
  const { styledRows } = await api.render('slots', input, {
    format: 'ascii',
    styled: true,
    now,
    config: { themeVariables: { sectionBkgColor: '#123456', altSectionBkgColor: '#abcdef' } },
  });
  const headers = styledRows.flat().filter((r) => r.text === 'Launch' || r.text === 'Review');
  expect(headers.map((r) => [r.text, r.series, r.style?.background])).toEqual([
    ['Launch', 0, '#123456'],
    ['Review', 1, '#abcdef'],
    ['Launch', 0, '#123456'],
  ]);
  for (const [id, label, slot] of [
    ['b', 'Build', 0],
    ['t', 'Test', 1],
    ['s', 'Ship', 0],
  ] as const) {
    expect(tree.find({ tag: 'rect', 'data-id': id, class: 'task' + slot })).toHaveLength(1);
    const row = styledRows.find((r) => r.some((run) => run.text === label))!;
    expect(row.find((r) => r.role === 'series')?.series).toBe(slot);
    expect(row.find((r) => r.text === label)).toMatchObject({
      series: slot,
      style: { background: slot === 0 ? '#123456' : '#abcdef' },
    });
  }
});

it('reports author formatting independently of milestone and clickable task fonts', async () => {
  const src = readFileSync(new URL('./fixtures/implied-emphasis.mmd', import.meta.url), 'utf8');
  const m = createMermaid();
  const plain = await m.render('d', src, { format: 'ascii', now });
  const styled = m.renderSync(src, { id: 'd', format: 'ascii', styled: true, now });
  expect(styled.text).toBe(plain.text);
  const labels = styled.styledRows.flat();
  expect(labels.find((r) => r.text === 'Milestone')?.style?.italic).toBe(true);
  expect(labels.find((r) => r.text === 'Clickable')?.style?.bold).toBe(true);
  expect(plain.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
    ['t:m2', 't:m3'],
  ]);
  expect(styled.warnings.filter((w) => w.feature === 'emphasis').map((w) => w.astIds)).toEqual([
    ['t:m3'],
  ]);
});

it('applies todayMarker stroke colour in styled output and reports dropped todayMarker styles', async () => {
  const styledToday = source.replace('gantt', 'gantt\n  todayMarker stroke-width:5px,stroke:#0f0');
  const m = createMermaid();
  const styled = await m.render('today', styledToday, { format: 'ascii', styled: true, now });
  const todayRow = styled.styledRows.find((row) => row.some((run) => run.text === 'Today'))!;
  expect(todayRow.find((run) => run.text === '│')?.style?.foreground).toBe('#0f0');
  const styledDrop = styled.warnings.find(
    (w) => w.code === 'ASCII_DROPPED' && w.feature === 'style'
  );
  expect(styledDrop?.astIds?.length).toBe(1);

  const plain = await m.render('today', styledToday, { format: 'ascii', now });
  const plainDrop = plain.warnings.find((w) => w.code === 'ASCII_DROPPED' && w.feature === 'style');
  expect(plainDrop?.astIds).toEqual(styledDrop?.astIds);
});
