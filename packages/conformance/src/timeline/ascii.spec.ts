import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { TimelineLayout } from '@mermaid-js/diagram-timeline/testing';
import { createMermaid } from 'mermaid';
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

textFixtureProperties('timeline', (_source, result, _charset, captured) => {
  const layout = captured.layout as TimelineLayout;
  for (const box of [...layout.sections, ...layout.periods.flatMap((p) => [p, ...p.events])]) {
    for (const runs of box.label.lines) {
      expect(result.text).toContain(
        runs
          .map((r) => r.text)
          .join('')
          .trimEnd()
      );
    }
  }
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
