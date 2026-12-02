import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkXyChartSymbols } from './symbols-capture.ts';
import type { XyChartSymbols } from './symbols-capture.ts';

/**
 * The oracle expectations re-run through the language service for xychart (language.md step 8,
 * D99 suite 2, R-LANG-1, #512): categories, plots, rename and folding, checked against the
 * mermaid v12 DB as captured (`symbols-capture.ts`, D863, which lists the checks) over the XY
 * chart gate corpus (D389).
 *
 * The service loads the facet through the generated registry row (xychart's manifest
 * `language` entry, #513).
 */
const service = createLanguageService();
await service.preload({ types: ['xychart'] });

describe('xychart symbols and folding through the service match v12', () => {
  it('over the gate corpus', async () => {
    const { problems, checked, categories, plots, renames, folds } = await checkXyChartSymbols(
      symbolsV12<XyChartSymbols>('xychart')
    );
    expect(problems).toEqual([]);
    expect(checked).toBeGreaterThan(300);
    expect(categories).toBeGreaterThan(500);
    expect(plots).toBeGreaterThan(50);
    expect(renames).toBeGreaterThan(200);
    expect(folds).toBeGreaterThan(5);
  }, 600_000);

  it('loads the facet from the generated registry, with the xyChart section (#513)', () => {
    const row = firstPartyFacets.find((e) => e.type === 'xychart');
    expect(row?.load).toBeTypeOf('function');
    expect(row?.section).toBe('xyChart');
    expect(service.update('x:///c', 'xychart\n  bar [1]').facet?.id).toBe('xychart');
  });
});
