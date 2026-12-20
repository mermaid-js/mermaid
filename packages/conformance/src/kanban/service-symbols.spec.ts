import { describe, expect, it } from 'vitest';
import { createLanguageService, firstPartyFacets } from '@mermaid-js/language-service';
import { symbolsV12 } from '../symbols-capture.ts';
import { checkKanbanSymbols } from './symbols-capture.ts';
import type { KanbanSymbols } from './symbols-capture.ts';
import type { KanbanSnapshot } from './v12.ts';

/**
 * The oracle expectations re-run through the language service for kanban (language.md step 8,
 * D99 suite 2, R-LANG-1, #463): item ids, classes, assignees and their rename, and folding,
 * checked against the mermaid v12 DB as captured (`symbols-capture.ts`, D863, which lists the
 * checks) over the kanban gate corpus.
 *
 * The service loads the facet through the generated registry row (kanban's manifest
 * `language` entry, #459).
 */
const service = createLanguageService();
await service.preload({ types: ['kanban'] });

describe('kanban symbols and folding through the service match v12', () => {
  it('over the gate corpus', async () => {
    const { problems, checked, repeats, classes, assignees, shared, renames, refusals, folds } =
      await checkKanbanSymbols(symbolsV12<KanbanSymbols, KanbanSnapshot['nodes']>('kanban'));
    expect(checked).toBeGreaterThan(500);
    expect(repeats).toBeGreaterThan(20);
    expect(classes).toBeGreaterThan(30);
    expect(assignees).toBeGreaterThan(150);
    expect(shared).toBeGreaterThan(10);
    expect(renames).toBeGreaterThan(100);
    expect(refusals).toBeLessThan(renames / 4);
    expect(folds).toBeGreaterThan(500);
    expect(problems).toEqual([]);
  }, 300_000);

  it('loads the facet from the generated registry (#459)', () => {
    const row = firstPartyFacets.find((e) => e.type === 'kanban');
    expect(row?.load).toBeTypeOf('function');
    expect(service.update('x:///k', 'kanban\n  todo\n').facet?.id).toBe('kanban');
  });
});
