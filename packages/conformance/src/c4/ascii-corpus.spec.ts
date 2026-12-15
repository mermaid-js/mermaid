import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMermaid } from 'mermaid';
import { c4Cases, c4Corpus } from './corpus.ts';
import { describeC4AsciiProperties } from '../ascii/c4-properties.ts';

// ASCII render properties of C4 (#545, D459, R-ASCII-9) over the C4 corpus: e2e fixtures, v12
// spec and syntax-page strings, the cases file. The properties are in `ascii-properties.ts`,
// which the c4-beta suite runs over its own corpus.
describeC4AsciiProperties(
  'c4 ascii corpus properties (#545, D459, R-ASCII-9)',
  async () => [...(await c4Corpus()), ...c4Cases()],
  100
);

it.each(['ascii', 'unicode'] as const)(
  'reports only shortened relation labels in %s',
  async (charset) => {
    const src = readFileSync(
      new URL('../../../../e2e/diagrams/c4/pr-check/dynamic-diagram.mmd', import.meta.url),
      'utf8'
    );
    const api = createMermaid();
    const options = { format: 'ascii', ascii: { charset } } as const;
    const plain = await api.render('steps', src, options);
    const styled = api.renderSync(src, { ...options, styled: true });
    for (const result of [plain, styled]) {
      expect(result.warnings.filter((w) => w.feature === 'relation-label')).toEqual([
        expect.objectContaining({ code: 'ASCII_DROPPED', astIds: ['rel:spa->api'] }),
      ]);
      expect(result.text).toContain('2: Validates against');
      expect(result.text).toContain('3: Returns token');
    }

    const wrapped = await api.render('steps', src, { ...options, config: { wrap: true } });
    expect(wrapped.text).toContain('1: Submits');
    expect(wrapped.text).toContain('credentials');
    expect(wrapped.warnings.filter((w) => w.feature === 'relation-label')).toEqual([]);
  }
);
