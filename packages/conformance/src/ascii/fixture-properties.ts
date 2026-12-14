import { join } from 'node:path';
import { expect, it } from 'vitest';
import { createMermaid, MermaidError, type Prepared, type TextRenderResult } from 'mermaid';
import type { LaidOut } from '@mermaid-js/core';
import { corpusFromDir, REPO_ROOT } from '../corpus.ts';
import { sizeFaults } from './flow-checks.ts';

/** Common D931 invariants. Each port asserts its reading task separately on the public result. */
export function textFixtureProperties(
  directory: string,
  check?: (
    source: string,
    result: TextRenderResult,
    charset: 'unicode' | 'ascii',
    layout: LaidOut,
    prepared: Prepared
  ) => void
): void {
  it(`renders the ${directory} fixtures in both charsets (D931)`, async () => {
    const m = createMermaid();
    m.initialize({ deterministic: true });
    let captured: LaidOut | undefined;
    if (check)
      await m.registerPlugins([
        { id: 'check-text-fixture', postLayout: (laid) => (captured = laid) },
      ]);
    const now = Date.UTC(2025, 5, 2);
    let valid = 0;
    for await (const { id, source } of corpusFromDir(
      join(REPO_ROOT, 'e2e/diagrams', directory),
      directory
    )) {
      try {
        await m.render('fixture', source, { now });
      } catch (error) {
        if (!(error instanceof MermaidError)) throw error;
        if (error.code === 'SYNTAX') {
          await expect(
            m.render('fixture', source, { format: 'ascii', now }),
            id
          ).rejects.toMatchObject({ code: error.code });
        }
        continue;
      }
      valid++;
      for (const charset of ['unicode', 'ascii'] as const) {
        const options = { format: 'ascii', now, ascii: { charset } } as const;
        const result = await m.render('fixture', source, options);
        if (check) {
          expect(captured?.units, id).toBe('cell');
          check(source, result, charset, captured!, await m.prepare(source, options));
        }
        expect(sizeFaults(result), id).toEqual([]);
        expect(m.renderSync(source, { ...options, id: 'fixture' }), id).toEqual(result);
      }
    }
    expect(valid).toBeGreaterThan(0);
  }, 120_000);
}
