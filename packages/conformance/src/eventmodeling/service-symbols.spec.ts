import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkEventModelingSymbols } from './symbols-capture.ts';
import type { EventModelSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for event modeling (language.md
 * step 8, D99 suite 2, R-LANG-1, D528, #609): symbols, hover, folding and rename, checked
 * against the mermaid v12 DB as captured (`symbols-capture.ts`, D863, which lists the checks)
 * over the event modeling corpus.
 *
 * The service loads the facet through the generated registry row (event modeling's manifest
 * `language` entry, #611).
 */
const service = createLanguageService();
await service.preload({ types: ['eventmodeling'] });

describe('event modeling symbols, hover, folding and rename through the service match v12', () => {
  it('over the corpus', async () => {
    const { problems, n, renamed } = await checkEventModelingSymbols(
      symbolsV12<EventModelSnapshot>('eventmodeling')
    );
    expect(problems).toEqual([]);
    expect(n.sources).toBeGreaterThan(30);
    expect(n.frames).toBeGreaterThan(100);
    expect(n.refs).toBeGreaterThan(n.frames);
    expect(n.data).toBeGreaterThan(5);
    expect(n.lanes).toBeGreaterThan(50);
    expect(n.folds).toBeGreaterThan(5);
    expect(renamed).toBeGreaterThan(100);
  }, 120_000);

  it('loads the facet from the generated registry (#611)', () => {
    const row = firstPartyFacets.find((e) => e.type === 'eventmodeling');
    expect(row?.load).toBeTypeOf('function');
    expect(service.update('x:///t', 'eventmodeling\ntf 01 evt A\n').facet?.id).toBe(
      'eventmodeling'
    );
  });
});
