import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { JourneyLayout } from '@mermaid-js/diagram-journey/testing';
import { createMermaid } from 'mermaid';
import { checkJourney } from '../ascii/time-chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';

const source = readFileSync(new URL('./fixtures/scored-actors.mmd', import.meta.url), 'utf8');

it('shows resolved scores and participating actors for each occurrence of a task', async () => {
  const { text } = await createMermaid().render('journey', source, { format: 'ascii' });
  const rows = text
    .split('\n')
    .filter((r) => r.startsWith('Sign up') || r.startsWith('First run') || r.startsWith('Wait'));
  expect(rows).toHaveLength(4);
  expect(rows[0]).toMatch(/Sign up\s+2\s+●●\s+Lia$/u);
  expect(rows[1]).toMatch(/First run\s+4\s+●●●●\s+Lia, Bo$/u);
  expect(rows[2]).toMatch(/First run\s+5\s+●●●●●\s+Bo, Lia, Lia$/u);
  expect(rows[3]).toMatch(/Wait\s+0\s+○$/u);
});
textFixtureProperties('journey', (_source, result, charset, captured) => {
  checkJourney(result.text, captured.layout as JourneyLayout, charset);
});

it.each(['ascii', 'unicode'] as const)('pins the actor fixture in %s', async (charset) => {
  const fixture = readFileSync(
    new URL('../../../../e2e/diagrams/journey/baseline/actors/legend.mmd', import.meta.url),
    'utf8'
  );
  const r = await createMermaid().render('journey', fixture, {
    format: 'ascii',
    ascii: { charset },
  });
  expect(r.text + '\n').toBe(
    readFileSync(new URL('./fixtures/legend.' + charset + '.txt', import.meta.url), 'utf8')
  );
});

it('preserves actor colours, wide graphemes and score marks at narrow widths', async () => {
  const text = source.replaceAll('Lia', '👩‍👩‍👦');
  const m = createMermaid();
  m.initialize({ journey: { actorColours: ['#112233', '#445566'] } });
  const options = { format: 'ascii', ascii: { maxWidth: 13 } } as const;
  const plain = await m.render('journey', text, options);
  const styled = await m.render('journey', text, { ...options, styled: true });
  expect(styled.text).toBe(plain.text);
  const runs = styled.styledRows.flat();
  expect(runs.find((r) => r.text.includes('👩‍👩‍👦'))?.style?.foreground).toBe('#445566');
  expect(runs.find((r) => r.text.includes('●●'))?.role).toBe('series');
  expect(plain.warnings.some((w) => w.code === 'ASCII_DROPPED')).toBe(true);
  expect(styled.warnings.some((w) => w.code === 'ASCII_DROPPED')).toBe(false);
});

it('reports each affected actor mention and includes the bold title in the plain diagnostic', async () => {
  const markup = source
    .replace('journey', 'journey\n  title <b>Journey</b>')
    .replaceAll('Lia', '<u>Lia</u>');
  const m = createMermaid();
  const styled = await m.render('journey', markup, { format: 'ascii', styled: true });
  expect(styled.warnings.find((w) => w.feature === 'emphasis')?.astIds).toHaveLength(4);
  const plain = await m.render('journey', markup, { format: 'ascii' });
  expect(plain.warnings.find((w) => w.feature === 'emphasis')?.astIds).toHaveLength(5);
});

it('honours actor variables ahead of actorColours and section fills behind task labels', async () => {
  const m = createMermaid();
  m.initialize({
    journey: { actorColours: ['#ff0000'], sectionColours: ['#112244'] },
    themeVariables: { actor0: '#123456', fillType0: '#432112', faceColor: '#c0ffee' },
  });
  const r = await m.render('journey', source, { format: 'ascii', styled: true });
  const first = r.styledRows.find((row) =>
    row
      .map((run) => run.text)
      .join('')
      .startsWith('First run')
  )!;
  expect(first[0]?.style).toMatchObject({ foreground: '#112244', background: '#432112' });
  expect(first.find((run) => run.text.includes('●'))?.style?.foreground).toBe('#c0ffee');
  expect(
    first
      .filter((run) => run.style?.foreground === '#123456')
      .map((run) => run.text)
      .join('')
  ).toBe('Bo');
});
