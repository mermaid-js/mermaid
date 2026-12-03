import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkVennSymbols } from './symbols-capture.ts';
import type { VennSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for venn (language.md step 8,
 * D99 suite 2, R-LANG-1, D418, #498): sets, text nodes, styles, folding and rename, checked
 * against the mermaid v12 DB as captured (`symbols-capture.ts`, D863, which lists the checks)
 * over the venn gate corpus.
 *
 * The service loads the facet through the generated registry row (venn's manifest `language`
 * entry, #501).
 */
const service = createLanguageService();
await service.preload({ types: ['venn'] });

describe('venn symbols, folding and rename through the service match v12', () => {
  it('over the gate corpus', async () => {
    const { problems, n, r } = await checkVennSymbols(symbolsV12<VennSnapshot, unknown>('venn'));
    expect(problems).toEqual([]);
    expect(n.checked).toBeGreaterThan(800);
    expect(n.sets).toBeGreaterThan(1500);
    expect(n.undeclared).toBeGreaterThan(5);
    expect(n.texts).toBeGreaterThan(200);
    expect(n.styles).toBeGreaterThan(100);
    expect(n.folds).toBeGreaterThan(100);
    expect(r.sets).toBeGreaterThan(1000);
    expect(r.texts).toBeGreaterThan(200);
    expect(r.clashes).toBeGreaterThan(500);
    process.stdout.write(`venn service symbols: ${JSON.stringify({ ...n, renamed: r })}\n`);
  }, 600_000);

  it('loads the facet from the generated registry (#501)', () => {
    expect(firstPartyFacets.find((e) => e.type === 'venn')?.load).toBeTypeOf('function');
    expect(service.update('x:///v', 'venn-beta\n  set A\n').facet?.id).toBe('venn');
  });
});
