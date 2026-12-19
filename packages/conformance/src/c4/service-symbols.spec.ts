import { describe, expect, it } from 'vitest';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkC4Symbols } from './symbols-capture.ts';
import type { C4Snapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for C4 (language.md, D99 suite
 * 2, R-LANG-1, #543, D458): aliases, rename and folding, checked against the mermaid v12 DB as
 * captured (`symbols-capture.ts`, D863, which lists the checks) over the c4 gate corpus.
 *
 * The service loads the facet from the generated registry row (#542), as kanban's does.
 */
describe('c4 symbols and folding through the service match v12', () => {
  it('over the gate corpus', async () => {
    const { problems, checked, aliases, merged, ends, renames, refusals, divergent, folds } =
      await checkC4Symbols(symbolsV12<C4Snapshot>('c4'));
    expect(problems).toEqual([]);
    // Measured: 1,550 sources checked, 299 left out, 4,045 aliases, 18 merged statements, 3,963
    // ends, 3,998 renames, 47 refusals, 807 folds.
    expect(checked).toBeGreaterThan(1500);
    expect(divergent).toBeLessThan(checked / 4);
    expect(aliases).toBeGreaterThan(4000);
    expect(merged).toBeGreaterThan(10);
    expect(ends).toBeGreaterThan(3900);
    expect(renames + refusals).toBe(aliases);
    expect(refusals).toBeGreaterThan(10);
    expect(folds).toBeGreaterThan(800);
  }, 600_000);
});
