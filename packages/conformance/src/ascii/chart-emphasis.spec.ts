import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid, type TextRenderResult } from 'mermaid';

function droppedEmphasisIds(result: TextRenderResult) {
  const warnings = result.warnings.filter(
    (w) => w.code === 'ASCII_DROPPED' && w.feature === 'emphasis'
  );
  expect(warnings).toHaveLength(1);
  return warnings[0]?.astIds ?? [];
}

it.each(['pie', 'xychart', 'quadrant-chart', 'radar', 'treemap', 'venn', 'wardley'])(
  '%s keeps supported author emphasis and groups the rest by AST id',
  async (diagram) => {
    const source = readFileSync(
      new URL(
        `../../../../e2e/diagrams/${diagram}/nightly-check/label-syntax.mmd`,
        import.meta.url
      ),
      'utf8'
    );
    const api = createMermaid();
    const plain = await api.render('plain', source, { format: 'ascii' });
    const rich = await api.render('rich', source, { format: 'ascii', styled: true });
    const plainIds = droppedEmphasisIds(plain);
    const richIds = droppedEmphasisIds(rich);
    expect(richIds.length).toBeGreaterThan(0);
    expect(richIds.length).toBeLessThan(plainIds.length);
    for (const id of richIds) expect(plainIds).toContain(id);
    expect(
      rich.styledRows.some((line) =>
        line
          .filter((r) => r.style?.bold)
          .map((r) => r.text)
          .join('')
          .includes('bold')
      )
    ).toBe(true);
    expect(
      rich.styledRows.some((line) =>
        line
          .filter((r) => r.style?.italic)
          .map((r) => r.text)
          .join('')
          .includes('ital')
      )
    ).toBe(true);
  }
);
it.each([
  'cynefin/pr-check/should-render-cynefin-with-accessibility-directives.mmd',
  'treemap/baseline/accessibility/acc-title-and-descr.mmd',
  'wardley/nightly-check/render-acc-title-descr.mmd',
  'radar/nightly-check/parser-model.mmd',
])('reports accessibility statements omitted from the drawing of %s', async (path) => {
  const source = readFileSync(new URL(`../../../../e2e/diagrams/${path}`, import.meta.url), 'utf8');
  const r = await createMermaid().render('a11y', source, { format: 'ascii', styled: true });
  const warnings = r.warnings.filter(
    (w) => w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === 'accessibility'
  );
  expect(warnings).toHaveLength(1);
  expect(warnings[0]).toHaveProperty('astIds', ['accTitle', 'accDescr']);
});
