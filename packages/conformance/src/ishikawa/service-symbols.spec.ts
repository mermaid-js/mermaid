import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkIshikawaSymbols } from './symbols-capture.ts';
import type { IshikawaSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for ishikawa (language.md
 * step 8, D99 suite 2, R-LANG-1, D497, #584): symbols, folding and rename, checked against the
 * mermaid v12 DB as captured (`symbols-capture.ts`, D863, which lists the checks) over the
 * ishikawa gate corpus.
 *
 * The service loads the facet through the generated registry row (ishikawa's manifest
 * `language` entry, #585).
 */
const service = createLanguageService();
await service.preload({ types: ['ishikawa'] });

describe('ishikawa symbols, folding and rename through the service match v12', () => {
  it('over the gate corpus', async () => {
    const { problems, n } = await checkIshikawaSymbols(
      symbolsV12<string, IshikawaSnapshot['nodes']>('ishikawa')
    );
    expect(problems).toEqual([]);
    // 621 sources, 2,184 causes (5 repeated labels), 573 folds, 1,847 renames read back.
    expect(n.sources).toBeGreaterThan(500);
    expect(n.causes).toBeGreaterThan(2000);
    expect(n.repeats).toBeGreaterThan(0);
    expect(n.folds).toBeGreaterThan(500);
    expect(n.renamed).toBeGreaterThan(1500);
    process.stdout.write(`ishikawa service symbols: ${JSON.stringify(n)}\n`);
  }, 600_000);

  it('loads the facet from the generated registry (#585)', () => {
    expect(firstPartyFacets.find((e) => e.type === 'ishikawa')?.load).toBeTypeOf('function');
    expect(service.update('x:///i', 'ishikawa\n  Effect\n    Cause\n').facet?.id).toBe('ishikawa');
  });
});
