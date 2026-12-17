import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import type { CynefinLayout, CynefinModel } from '@mermaid-js/diagram-cynefin/testing';
import { labelLines, sourceLabel } from '../ascii/chart-checks.ts';
import { textFixtureProperties } from '../ascii/fixture-properties.ts';
const fixture = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
textFixtureProperties('cynefin', (_source, result, charset, laid, prepared) => {
  const layout = laid.layout as CynefinLayout,
    model = prepared.parse.model as CynefinModel;
  const rows = result.text.split('\n');
  const title = (s: string) => s[0]!.toUpperCase() + s.slice(1);
  const divider = rows.findIndex(
    (s) => s.includes('Confusion') && s.includes(charset === 'ascii' ? '|' : '│')
  );
  expect(divider).toBeGreaterThan(0);
  const bottom = rows.findIndex(
    (s, i) => i > divider && s.includes('Chaotic') && s.includes('Clear')
  );
  expect(bottom).toBeGreaterThan(divider);
  for (const heading of layout.labels) {
    const region =
      heading.domain === 'confusion'
        ? rows.slice(divider, bottom)
        : ['clear', 'chaotic'].includes(heading.domain)
          ? rows.slice(bottom)
          : rows.slice(0, divider);
    expect(region.join('\n')).toContain(title(heading.domain));
    const items = model.domains.find((d) => d.name === heading.domain)?.items ?? [];
    for (const item of items) {
      const text = item.markdown ? item.label.slice(1, -1) : item.label;
      for (const line of sourceLabel(text, item.markdown, prepared))
        expect(region.join('\n')).toContain(line);
    }
  }
  let last = bottom;
  for (const [i, t] of model.transitions.entries()) {
    const path = title(t.from) + (charset === 'ascii' ? ' -> ' : ' → ') + title(t.to);
    const label = layout.transitions[i]?.label;
    const expected = path + (label ? '  ' + (labelLines(label.text)[0] ?? '') : '');
    const row = rows.findIndex((r, k) => k > last && r.trimEnd() === expected.trimEnd());
    expect(row).toBeGreaterThan(last);
    last = row;
  }
});
it('encloses Confusion between the two domain pairs and preserves parallel transition endpoints', async () => {
  const r = await createMermaid().render('domains', fixture('./fixtures/center.mmd'), {
    format: 'ascii',
    styled: true,
    ascii: { charset: 'ascii', maxWidth: 24 },
    config: {
      cynefin: { showDomainDescriptions: false },
      themeVariables: { cynefinConfusionBg: '#ed7700' },
    },
  });
  const rows = r.text.split('\n');
  const top = rows.findIndex((s) => s.includes('Experiment') && s.includes('Analyze'));
  const central = rows.findIndex((s) => s.includes('Confusion'));
  const bottom = rows.findIndex((s) => s.includes('Stabilize') && s.includes('Repeat'));
  expect(top).toBeGreaterThan(0);
  expect(central).toBeGreaterThan(top);
  expect(bottom).toBeGreaterThan(central);
  expect(rows.slice(central, bottom).join('\n')).toContain('東京');
  expect(rows.slice(-2)).toEqual([
    'Complex -> Complicated  evidence',
    'Complex -> Complicated  more evidence',
  ]);
  expect(r.styledRows[central]?.some((run) => run.style?.background === '#ed7700')).toBe(true);
  expect(r.warnings.map((w) => w.code)).toContain('CYNEFIN_SELF_LOOP');
  expect(r.warnings.map((w) => w.code)).toContain('ASCII_TOO_WIDE');
});
it('displays the empty five-domain framework in diagram order', async () => {
  const r = await createMermaid().render(
    'empty',
    fixture(
      '../../../../e2e/diagrams/cynefin/pr-check/should-render-an-empty-cynefin-framework.mmd'
    ),
    { format: 'ascii', ascii: { charset: 'ascii' } }
  );
  const rows = r.text.split('\n');
  const top = rows.findIndex((s) => s.includes('Complex') && s.includes('Complicated'));
  const middle = rows.findIndex((s) => s.includes('Confusion'));
  const bottom = rows.findIndex((s) => s.includes('Chaotic') && s.includes('Clear'));
  expect(top).toBeGreaterThan(0);
  expect(middle).toBeGreaterThan(top);
  expect(bottom).toBeGreaterThan(middle);
  expect(r.text).toContain('Probe -> Sense -> Respond');
});

it.each(['ascii', 'unicode'] as const)('pins the domains example in %s', async (charset) => {
  const input = fixture(
    '../../../../e2e/diagrams/cynefin/pr-check/should-render-a-cynefin-diagram-with-transitions.mmd'
  );
  const options = { format: 'ascii', ascii: { charset } } as const;
  const api = createMermaid();
  await api.prepare(input, options);
  expect(api.renderSync(input, options).text).toBe(
    fixture(`./fixtures/domains.${charset}.txt`).trimEnd()
  );
});
it('reports dropped label styles once with precisely the affected items and transitions', async () => {
  const input = fixture('../../../../e2e/diagrams/cynefin/nightly-check/label-syntax.mmd');
  const api = createMermaid();
  const plain = await api.render('plain', input, { format: 'ascii' });
  const rich = await api.render('rich', input, { format: 'ascii', styled: true });
  const emphasis = (r: typeof plain) =>
    r.warnings.filter(
      (w) => w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === 'emphasis'
    );
  expect(emphasis(plain)).toHaveLength(1);
  expect(emphasis(rich)).toHaveLength(1);
  const parsed = (await api.prepare(input)).parse.model as CynefinModel;
  const attached = parsed.domains.find((d) => d.name === 'chaotic')!.items[0]!.ast;
  const edge = parsed.transitions.find((t) => t.from === 'chaotic')!.ast;
  expect(emphasis(rich)[0]).toMatchObject({ astIds: [attached, edge] });
  expect(
    rich.styledRows.some((line) =>
      line
        .filter((r) => r.style?.bold)
        .map((r) => r.text)
        .join('')
        .includes('bold')
    )
  ).toBe(true);
});

it('wraps domain items inside the two complete padded frames', async () => {
  const result = await createMermaid().render('width', fixture('./fixtures/width-budget.mmd'), {
    format: 'ascii',
    ascii: { maxWidth: 40 },
    config: { cynefin: { showDomainDescriptions: false } },
  });
  expect(result.columns).toBeLessThanOrEqual(40);
  expect(result.text).toContain('one two three');
  expect(result.warnings).not.toContainEqual(expect.objectContaining({ code: 'ASCII_TOO_WIDE' }));
});
