import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkSankeySymbols } from './symbols-capture.ts';
import type { SankeySnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for sankey (language.md step 8,
 * D99 suite 2, R-LANG-1, #504): names, rename and folding, checked against the mermaid v12 DB
 * as captured (`symbols-capture.ts`, D863, which lists the checks) over the sankey gate corpus.
 *
 * The service loads the facet through the generated registry row (sankey's manifest
 * `language` entry, #503).
 */
const service = createLanguageService();
await service.preload({ types: ['sankey'] });

describe('sankey symbols, rename and folding through the service match v12', () => {
  it('over the gate corpus', async () => {
    const { problems, checked, names, repeated, dropped, renames, refusals, folds } =
      await checkSankeySymbols(symbolsV12<SankeySnapshot>('sankey'));
    expect(problems).toEqual([]);
    expect(checked).toBeGreaterThan(600);
    expect(names).toBeGreaterThan(3000);
    expect(repeated).toBeGreaterThan(900);
    expect(dropped).toBeGreaterThan(0);
    expect(renames).toBeGreaterThan(5000);
    expect(refusals).toBeGreaterThan(0);
    expect(folds).toBeGreaterThan(600);
  }, 600_000);

  it('loads the sankey facet from the generated registry row', () => {
    const row = firstPartyFacets.find((e) => e.type === 'sankey');
    expect(row?.load).toBeDefined();
    expect(service.update('x:///s', 'sankey\na,b,1\n').facet?.id).toBe('sankey');
  });
});
