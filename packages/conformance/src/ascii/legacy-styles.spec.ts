import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { REPO_ROOT } from '../corpus.ts';
const api = createMermaid();
const fixture = (path: string) =>
  readFileSync(join(REPO_ROOT, 'e2e/diagrams', path + '.mmd'), 'utf8');
it.each(['mindmap', 'ishikawa', 'packet', 'sequence', 'tree-view'])(
  'styles the visible labels and structure in %s (D931)',
  async (type) => {
    const source = fixture(type + '/nightly-check/label-syntax-compat');
    const options = { format: 'ascii', ascii: { charset: 'ascii' } } as const;
    const plain = await api.render('m', source, options);
    const out = await api.render('m', source, { ...options, styled: true });
    expect(out.styledRows.map((r) => r.map((s) => s.text).join('')).join('\n')).toBe(plain.text);
    const runs = out.styledRows.flat();
    expect(runs.some((r) => r.role === 'label' && r.style?.bold && r.text.includes('bold'))).toBe(
      true
    );
    expect(runs.some((r) => r.role === 'label' && r.style?.italic && r.text.includes('ital'))).toBe(
      true
    );
    expect(runs.some((r) => r.role === (type === 'packet' ? 'border' : 'connector'))).toBe(true);
  }
);

it('retains the two nested sequence highlight colors and reports only unsupported features', async () => {
  const source = fixture('sequence/pr-check/should-render-rect-around-and-inside-loops');
  const plain = await api.render('s', source, { format: 'ascii' });
  const out = await api.render('s', source, { format: 'ascii', styled: true });
  expect(plain.warnings.some((w) => w.feature === 'style')).toBe(true);
  expect(out.warnings.some((w) => w.feature === 'style')).toBe(false);
  const runs = out.styledRows.flat();
  for (const color of ['rgb(204, 0, 102)', 'rgb(153, 153, 255)'])
    expect(runs.some((r) => r.role === 'fill' && r.style?.background === color)).toBe(true);
});

it.each(['mindmap', 'ishikawa', 'sequence', 'packet'])(
  'limits %s emphasis warnings to labels with remaining losses',
  async (type) => {
    const source = fixture(type + '/nightly-check/label-syntax-compat');
    const [plain, styled] = await Promise.all([
      api.render('s', source, { format: 'ascii' }),
      api.render('s', source, { format: 'ascii', styled: true }),
    ]);
    const ids = (warnings: typeof plain.warnings) =>
      warnings.filter((w) => w.feature === 'emphasis').flatMap((w) => w.astIds as string[]);
    expect(ids(styled.warnings).length).toBeGreaterThan(0);
    expect(ids(styled.warnings).length).toBeLessThan(ids(plain.warnings).length);
  }
);

it('assigns the treeView emphasis to the written name content between its literal tag spellings', async () => {
  const source = readFileSync(
    new URL('../treeView/fixtures/tag-name.mmd', import.meta.url),
    'utf8'
  );
  const out = await api.render('tree', source, { format: 'ascii', styled: true });
  const runs = out.styledRows[0]!;
  expect(
    runs
      .map((r) => (r.style?.bold ? '^'.repeat(r.text.length) : ' '.repeat(r.text.length)))
      .join('')
  ).toBe(
    ' '.repeat(out.text.indexOf('>b<') + 1) +
      '^' +
      ' '.repeat(out.text.length - out.text.indexOf('>b<') - 2)
  );
});
