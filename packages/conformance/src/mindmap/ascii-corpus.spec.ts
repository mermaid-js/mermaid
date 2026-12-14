import { join } from 'node:path';
import { expect, it } from 'vitest';
import { preprocess } from '@mermaid-js/core/preprocess';
import { parseMindmap } from '@mermaid-js/diagram-mindmap/testing';
import { createMermaid } from 'mermaid';
import { corpusFromDir, REPO_ROOT } from '../corpus.ts';

it('attaches every fixture branch to its model parent and preserves simple labels', async () => {
  const api = createMermaid();
  for await (const { id, source } of corpusFromDir(
    join(REPO_ROOT, 'e2e/diagrams/mindmap'),
    'mindmap'
  )) {
    const preprocessed = preprocess(source);
    const parsed = parseMindmap(source, { preprocessed });
    if (parsed.diagnostics.some((d) => d.severity === 'error')) continue;
    const nodes = parsed.model.nodes;
    for (const charset of ['unicode', 'ascii'] as const) {
      const out = await api.render('m', source, { format: 'ascii', ascii: { charset } });
      const branch =
        charset === 'ascii'
          ? /^(?:\| {3}| {4})*([|`]--)(?: |$)/u
          : /^(?:│ {3}| {4})*([├└]──)(?: |$)/u;
      const body = out.text.split('\n');
      if (preprocessed.frontMatter?.title) {
        expect(body.shift()?.trim(), id).toBe(preprocessed.frontMatter.title);
      }
      const lines = body.filter((s, i) => i === 0 || branch.test(s));
      if (!nodes.length) {
        expect(out.text, id).toBe('');
        continue;
      }
      expect(lines, id).toHaveLength(nodes.length);
      const parents: number[] = [];
      for (const [i, node] of nodes.entries()) {
        const match = branch.exec(lines[i]!);
        const depth = match ? Math.ceil(match[0].length / 4) : 0;
        expect(parents[depth - 1], id).toBe(node.parent);
        parents[depth] = i;
        if (/^[\p{L}\p{N}]+$/u.test(node.label) && node.label.length < 12)
          expect(lines[i]!.slice(match?.[0].length ?? 0), id).toBe(node.label);
      }
    }
  }
});
