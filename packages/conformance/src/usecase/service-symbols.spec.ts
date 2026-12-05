import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkUsecaseSymbols } from './symbols-capture.ts';
import type { UsecaseSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for usecase (language.md step 8,
 * D99 suite 2, R-LANG-1, D477, #568): symbols, folding and rename, checked against the mermaid
 * v12 DB as captured (`symbols-capture.ts`, D863, which lists the checks) over the usecase
 * corpus and cases.
 *
 * The service loads the facet through the generated registry row (usecase's manifest
 * `language` entry, #567).
 */
describe('usecase symbols, folding and rename through the service match v12', () => {
  it('over the corpus and cases', async () => {
    const { problems, n } = await checkUsecaseSymbols(
      symbolsV12<string, UsecaseSnapshot>('usecase')
    );
    expect(problems).toEqual([]);
    expect(n.checked).toBeGreaterThan(100);
    expect(n.names).toBeGreaterThan(300);
    expect(n.quoted).toBeGreaterThan(10);
    expect(n.folds).toBeGreaterThan(10);
    expect(n.renamed).toBeGreaterThan(300);
    expect(n.clashes).toBeGreaterThan(100);
  }, 300_000);

  it('loads the facet from the generated registry (#567)', async () => {
    expect(firstPartyFacets.find((e) => e.type === 'usecase')?.load).toBeTypeOf('function');
    const service = createLanguageService();
    await service.preload({ types: ['usecase'] });
    expect(service.update('x:///u', 'usecase-beta\n  actor A\n').facet?.id).toBe('usecase');
  });
});
