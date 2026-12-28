import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { TimelineLayout } from '@mermaid-js/diagram-timeline/testing';
import { createMermaid } from 'mermaid';
import { checkTimeline } from '../ascii/time-chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const source = readFileSync(new URL('./fixtures/period-events.mmd', import.meta.url), 'utf8');

it('places both spring events below their period in LR order and keeps each Pilot', async () => {
  const { text } = await createMermaid().render('timeline', source, { format: 'ascii' });
  const lines = text.split('\n');
  const periods = lines.find((r) => r.includes('Spring'))!;
  const spring = periods.indexOf('Spring');
  expect(periods.indexOf('Before')).toBeLessThan(spring);
  const summer = periods.indexOf('Summer');
  expect(summer).toBeGreaterThan(spring);
  const invite = lines.findIndex((r) => r.includes('Invite'));
  const train = lines.findIndex((r) => r.includes('Train'));
  expect(train).toBeGreaterThan(invite);
  for (const [row, word] of [
    [invite, 'Invite'],
    [train, 'Train'],
  ] as const) {
    const x = lines[row]!.indexOf(word);
    expect(x).toBeGreaterThanOrEqual(spring);
    expect(x).toBeLessThan(summer);
  }
  expect(text.match(/Pilot/g)).toHaveLength(2);
});

textFixtureProperties('timeline', (_source, result, charset, captured) => {
  checkTimeline(result.text, captured.layout as TimelineLayout, charset);
});

it('stacks columns under a narrow budget and retains the complete family emoji', async () => {
  const text = source
    .replace('Invite', 'Invite 👩‍👩‍👦')
    .replace('timeline', 'timeline\n  accTitle: Seasons');
  const r = await createMermaid().render('tl', text, {
    format: 'ascii',
    ascii: { maxWidth: 13, charset: 'ascii' },
  });
  expect(r.text).toContain('Invite 👩‍👩‍👦');
  expect(
    r.text.split('\n').filter((row) => row.includes('Spring') && row.includes('Summer'))
  ).toHaveLength(0);
  expect(r.warnings.some((w) => w.code === 'ASCII_DROPPED')).toBe(true);
});

it.each(['ascii', 'unicode'] as const)(
  'pins separate section occurrences and the leading period in %s',
  async (charset) => {
    const name = 'leading-periods';
    const fixture = readFileSync(
      new URL(`../../../../e2e/diagrams/timeline/baseline/sections/${name}.mmd`, import.meta.url),
      'utf8'
    );
    const result = await createMermaid().render('timeline', fixture, {
      format: 'ascii',
      ascii: { charset },
    });
    expect(result.text + '\n').toBe(
      readFileSync(new URL(`./fixtures/${name}.${charset}.txt`, import.meta.url), 'utf8')
    );
  }
);

it('stacks TD periods and keeps spring events at their own branches', async () => {
  const m = createMermaid();
  const result = await m.render('time', source.replace('timeline', 'timeline TD'), {
    format: 'ascii',
    styled: true,
  });
  const rows = result.text.split('\n');
  expect(rows.find((r) => r.includes('Spring'))).toMatch(/Spring\s+├─ Invite/u);
  const event = rows.findIndex((r) => r.includes('Train'));
  expect(rows[event]).toMatch(/└─ Train/u);
  expect(rows.findIndex((r) => r.includes('Summer'))).toBeGreaterThan(event);
  expect(result.text.indexOf('Before')).toBeLessThan(result.text.indexOf('Pilot'));
  const runs = result.styledRows.flat();
  expect(runs.some((r) => r.role === 'connector')).toBe(true);
  expect(runs.find((r) => r.text.includes('Invite'))?.role).toBe('label');
});

it('assigns the classic timeline’s numbered author colours to their respective section labels', async () => {
  const fixture = readFileSync(
    new URL('../../../../e2e/diagrams/timeline/baseline/config/palette.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const options = { format: 'ascii', styled: true } as const;
  const r = await m.render('time', fixture, options);
  await m.render('warm', fixture);
  expect(m.renderSync(fixture, { id: 'time', ...options })).toEqual(r);
  const section = (name: string) =>
    r.styledRows.find((row) => row.map((run) => run.text).join('') === name)!;
  for (const run of section('Red'))
    expect(run.style).toMatchObject({ foreground: '#ffffff', background: '#ff0000' });
  for (const run of section('Blue')) expect(run.style?.background).toBe('#0000ff');
  expect(
    r.styledRows
      .flat()
      .some((run) => run.role === 'connector' && run.style?.foreground === '#00ff00')
  ).toBe(true);
});

it('reports unsupported markup at each event and retains bold and italic in styled rows', async () => {
  const fixture = readFileSync(
    new URL('../../../../e2e/diagrams/timeline/nightly-check/label-markup.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  const styled = await m.render('time', fixture, { format: 'ascii', styled: true });
  const loss = styled.warnings.find((w) => w.feature === 'emphasis');
  expect(loss?.astIds).toEqual(['ev:1.2', 'ev:1.3']);
  const plain = await m.render('time', fixture, { format: 'ascii' });
  expect(plain.warnings.find((w) => w.feature === 'emphasis')?.astIds).toEqual(
    expect.arrayContaining(['st:2', 'ev:1.1', 'ev:1.2', 'ev:1.3'])
  );
});

it('resolves a whole author palette at its actual length and keeps the selected theme’s tinted boxes', async () => {
  const section = async (config: Parameters<ReturnType<typeof createMermaid>['initialize']>[0]) => {
    const m = createMermaid();
    m.initialize(config);
    const r = await m.render('time', source, { format: 'ascii', styled: true });
    const row = r.styledRows.find((runs) => runs.map((v) => v.text).join('') === 'Pilot')!;
    return {
      label: row[0]!.style,
      connectors: r.styledRows.flat().filter((v) => v.role === 'connector'),
    };
  };
  const classic = await section({
    theme: 'classic',
    themeVariables: { cScale: ['#018203'], cScaleLabel: ['#0405aa'] },
  });
  expect(classic.label).toMatchObject({ background: '#018203', foreground: '#0405aa' });
  const tinted = await section({
    theme: 'default',
    themeVariables: { timelineSlotFill0: '#123456', textColor: '#222211', lineColor: '#ee11aa' },
  });
  expect(tinted.label).toMatchObject({ background: '#123456', foreground: '#222211' });
  expect(tinted.connectors[0]?.style?.foreground).toBe('#ee11aa');
  for (const theme of ['default', 'redux', 'neo'] as const) {
    const scaled = await section({
      theme,
      themeVariables: { cScale0: '#ff0000', cScaleLabel0: '#ffffff' },
    });
    expect(scaled.label, theme).toMatchObject({ background: '#ff0000', foreground: '#ffffff' });
  }
  const shortBorder = await (async () => {
    const m = createMermaid();
    m.initialize({
      theme: 'default',
      themeVariables: {
        borderColorArray: ['#aa0000'],
        cScale1: '#123456',
        cScaleLabel1: '#abcdef',
      },
    });
    const r = await m.render('time', source, { format: 'ascii', styled: true });
    return r.styledRows.flat().find((run) => run.text.includes('Winter'))?.style;
  })();
  expect(shortBorder).toMatchObject({ background: '#123456', foreground: '#abcdef' });
});

it('draws the connectors in an author’s lineColor in every theme family (#4263)', async () => {
  const connectors = async (
    theme: 'default' | 'base' | 'redux' | 'neo',
    cScaleLabel11?: string
  ) => {
    const m = createMermaid();
    m.initialize({
      theme,
      themeVariables: { lineColor: '#ee11aa', ...(cScaleLabel11 && { cScaleLabel11 }) },
    });
    const r = await m.render('time', source, { format: 'ascii', styled: true });
    const runs = r.styledRows.flat().filter((run) => run.role === 'connector');
    return new Set(runs.map((run) => run.style?.foreground));
  };
  for (const theme of ['default', 'base', 'redux', 'neo'] as const) {
    expect(await connectors(theme), theme).toEqual(new Set(['#ee11aa']));
    expect(await connectors(theme, '#123456'), theme).toEqual(new Set(['#ee11aa']));
  }
});

it('stacks TD events one cell below their exact inline width', async () => {
  const fixture = readFileSync(new URL('./fixtures/width-boundary.mmd', import.meta.url), 'utf8');
  const m = createMermaid();
  for (const maxWidth of [12, 13]) {
    const result = await m.render('timeline', fixture, { format: 'ascii', ascii: { maxWidth } });
    expect(
      result.text.split('\n').some((row) => row.includes('Year') && row.includes('Event'))
    ).toBe(maxWidth === 13);
    expect(result.columns).toBeLessThanOrEqual(maxWidth);
  }
});
