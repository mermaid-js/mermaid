import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

it.each([
  ['json', ['alpha', 'classDef:1', 'class:1', 'gamma', 'style:3']],
  ['usecase', ['actor:A', 'classDef:1', 'class:1', 'rel:link', 'style:3']],
] as const)(
  'attributes partial %s styles to their elements and contributing statements',
  async (type, ids) => {
    const src = readFileSync(
      new URL('./fixtures/' + type + '-style-sources.mmd', import.meta.url),
      'utf8'
    );
    const api = createMermaid();
    const opts = { format: 'ascii', styled: true } as const;
    const partial = await api.render('partial', src, opts);
    const warnings = partial.warnings.filter((w) => 'feature' in w && w.feature === 'style');
    expect(warnings).toHaveLength(1);
    expect([...(warnings[0]?.astIds ?? [])].sort()).toEqual([...ids].sort());
    const complete = api.renderSync(src.replaceAll(/,stroke-width:\dpx/g, ''), opts);
    expect(complete.warnings.some((w) => 'feature' in w && w.feature === 'style')).toBe(false);
    if (type === 'json') {
      for (const [label, stroke] of [
        ['beta', '#2468ac'],
        ['gamma', '#ace024'],
      ] as const) {
        const row = complete.styledRows.find((r) => r.some((run) => run.text.includes(label)));
        expect(
          row
            ?.filter((run) => run.role === 'border' && run.style?.foreground === stroke)
            .map((run) => run.text)
        ).toEqual(['│', '│']);
      }
    } else {
      expect(
        complete.styledRows
          .flat()
          .some((run) => run.role === 'connector' && run.style?.foreground === '#ace024')
      ).toBe(true);
    }
  }
);

it('reports unsupported usecase label emphasis on each affected element', async () => {
  const src = readFileSync(
    new URL('../../../../e2e/diagrams/usecase/nightly-check/label-syntax.mmd', import.meta.url),
    'utf8'
  );
  const out = await createMermaid().render('labels', src, { format: 'ascii', styled: true });
  const warnings = out.warnings.filter((w) => 'feature' in w && w.feature === 'emphasis');
  expect(warnings).toHaveLength(1);
  expect([...(warnings[0]?.astIds ?? [])].sort()).toEqual(
    ['actor:A5', 'boundary:B5', 'usecase:U5', 'usecase:S5', 'note:5', 'rel:A5->U5'].sort()
  );
  expect(out.styledRows.flat().some((run) => run.style?.bold && run.text.includes('bold'))).toBe(
    true
  );
});

it('attributes a contained usecase actor’s partial style to its statements', async () => {
  const source = readFileSync(
    new URL('./fixtures/usecase-style-sources.mmd', import.meta.url),
    'utf8'
  );
  const nested = source.replace('actor A', 'systemBoundary Shop\nactor A\nend');
  const r = await createMermaid().render('nested', nested, { format: 'ascii', styled: true });
  expect(r.warnings.find((w) => w.feature === 'style')?.astIds).toEqual(
    expect.arrayContaining(['classDef:1', 'class:1', 'style:3'])
  );
});

it.each([
  ['state', 'st:2'],
  ['block', 'classDef:unused'],
])('reports an unused %s class definition even without a styled target', async (type, id) => {
  const source = readFileSync(
    new URL('./fixtures/' + type + '-unused-class.mmd', import.meta.url),
    'utf8'
  );
  const m = createMermaid();
  for (const styled of [false, true]) {
    const r = await m.render('unused', source, { format: 'ascii', styled });
    expect(r.warnings.find((w) => w.feature === 'style')?.astIds).toEqual([id]);
  }
});
