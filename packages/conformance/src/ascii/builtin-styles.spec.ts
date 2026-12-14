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
