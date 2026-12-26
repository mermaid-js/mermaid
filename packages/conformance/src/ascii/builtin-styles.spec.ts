import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';

it.each([
  'agentflow/pr-check/long-word-stays-whole.mmd',
  'block/nightly-check/block-types-3-stadium.mmd',
  'c4/nightly-check/relationships/bidirectional-relationship.mmd',
  'c4beta/pr-check/b21-tech-on-person.mmd',
  'er-diagram/visual-check/er-subgraphs-default.mmd',
  'info/baseline/text/front-matter-title.mmd',
  'ishikawa/pr-check/5-should-render-with-no-children-root-only.mmd',
  'json/pr-check/flat-object.mmd',
  'kanban/baseline/config/max-width-off.mmd',
  'mindmap/nightly-check/html-dropped-icon-text.mmd',
  'packet/pr-check/should-render-a-simple-packet-diagram.mmd',
  'railroad/nightly-check/peg-base-theme.mmd',
  'requirement/nightly-check/html-dropped-title.mmd',
  'sequence/baseline/participants/mirror-actors-off.mmd',
  'tree-view/nightly-check/box-pass-through-accdescr-line.mmd',
  'usecase/nightly-check/parser-statements.mmd',
])('returns label ownership and reconstructs both charsets for %s (D931)', async (fixture) => {
  const src = readFileSync(new URL('../../../../e2e/diagrams/' + fixture, import.meta.url), 'utf8');
  const m = createMermaid();
  for (const charset of ['unicode', 'ascii'] as const) {
    const opts = { format: 'ascii', ascii: { charset } } as const;
    const plain = await m.render('text', src, opts);
    const styled = m.renderSync(src, { ...opts, styled: true });
    expect(styled.styledRows.flat().some((run) => run.role === 'label')).toBe(true);
    expect(styled.styledRows.map((row) => row.map((run) => run.text).join('')).join('\n')).toBe(
      plain.text
    );
    expect(styled.text).toBe(plain.text);
  }
});

it.each([
  ['c4/pr-check/update-element-style-colors.mmd', 'label', 'foreground', 'white'],
  ['c4/pr-check/update-element-style-colors.mmd', 'fill', 'background', 'purple'],
  ['c4/pr-check/update-element-style-colors.mmd', 'border', 'foreground', 'black'],
  ['c4beta/pr-check/tag-styles.mmd', 'connector', 'foreground', '#c2410c'],
  ['json/pr-check/fruits.mmd', 'border', 'foreground', '#ca8a04'],
  ['railroad/nightly-check/ir-railroad-config.mmd', 'fill', 'background', '#E0F0FF'],
  ['usecase/nightly-check/07-edge-styles-and-animation.mmd', 'connector', 'foreground', '#06c'],
] as const)('maps author color in %s onto %s cells', async (file, role, channel, color) => {
  const src = readFileSync(new URL('../../../../e2e/diagrams/' + file, import.meta.url), 'utf8');
  const out = await createMermaid().render('drawing', src, { format: 'ascii', styled: true });
  const runs = out.styledRows.flat();
  expect(
    runs.filter((run) => run.role === role).map((run) => run.style?.[channel]?.toLowerCase())
  ).toContain(color.toLowerCase());
  const droppedStyle = out.warnings.some((w) => 'feature' in w && w.feature === 'style');
  expect(droppedStyle).toBe(file.startsWith('c4beta/') || file.startsWith('usecase/'));
});

it.each([
  'git/baseline/features/title-and-accessibility.mmd',
  'eventmodeling/nightly-check/parser-title-acc.mmd',
])('reports accessibility declarations for %s in plain and styled output', async (file) => {
  const src = readFileSync(new URL('../../../../e2e/diagrams/' + file, import.meta.url), 'utf8');
  const m = createMermaid();
  for (const styled of [false, true]) {
    const out = await m.render('drawing', src, { format: 'ascii', styled });
    const warning = out.warnings.find(
      (w) => w.code === 'ASCII_DROPPED' && 'feature' in w && w.feature === 'accessibility'
    );
    expect(warning).toBeDefined();
    expect(
      warning && 'astIds' in warning && Array.isArray(warning.astIds) && warning.astIds.length > 0
    ).toBe(true);
  }
});
