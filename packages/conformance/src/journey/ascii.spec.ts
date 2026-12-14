import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { JourneyLayout } from '@mermaid-js/diagram-journey/testing';
import { createMermaid } from 'mermaid';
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
textFixtureProperties('journey', (_source, result, _charset, captured) => {
  const layout = captured.layout as JourneyLayout;
  const labels = [
    layout.title,
    ...layout.tasks.map((t) => t.label),
    ...layout.bands.map((b) => b.label),
    ...layout.legend.map((e) => e.label),
  ];
  for (const label of labels)
    for (const line of label?.text.lines ?? [])
      expect(result.text).toContain(
        line
          .map((r) => r.text)
          .join('')
          .trimEnd()
      );
  for (const task of layout.tasks) expect(result.text).toContain(String(task.drawnScore));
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
